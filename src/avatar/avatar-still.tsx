// 静止画の体。3Dと同じ体を同じカメラで写した絵（tools/avatar/still.mjs）に、部位ごとの光の層を、濃さ（opacity）で重ねる。
// 3D が来るまで・3D が使えないとき・自己ベストの演出・ふり返りで使う。three.js は読まない
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, JSX, MouseEvent } from 'react';
import { MUSCLES } from '../muscles.ts';
import type { Muscle } from '../muscles.ts';
import type { Levels } from '../coach/types.ts';
import type { Side } from './avatar.ts';
import type { Palette } from './body.ts';
import { FRAME } from './frame.ts';
import { SEEN } from './spine.ts';
import { CURVES, STILL, stillUrl } from './still/data.ts';
import type { Box, StillMuscle } from './still/data.ts';

export type { Side } from './avatar.ts';
export type { Palette } from './body.ts';

const SIDES: readonly Side[] = ['front', 'back'];
export const COVER: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' };

// ---------- 値 ----------
const clean = (v: number | undefined) => (v !== undefined && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
/** 部位の濃さから、層の opacity へ */
function along(curve: readonly number[], v: number): number {
  const i = Math.min(9, Math.floor(v * 10)), a = curve[i] ?? 0;
  return a + ((curve[i + 1] ?? 1) - a) * (v * 10 - i);
}

/** 読み上げの名前（「前部」は「全部」と聞き分けにくいので、言い換える） */
export const SPOKEN: Partial<Record<Muscle, string>> = { delt_front: '肩の前', delt_side: '肩の横', delt_rear: '肩の後ろ' };
/** 体の要約。例: 「胸 100%、肩の前 70%」 */
export function describeLevels(levels: Levels, palette: Palette): string {
  const list = MUSCLES.map(m => ({ name: SPOKEN[m.id] ?? m.label, v: Math.round(clean(levels[m.id]) * 100) }));
  const text = (l: typeof list) => l.map(m => `${m.name} ${m.v}%`).join('、');
  if (palette === 'recovery') {
    const rest = list.filter(m => m.v < 100).sort((a, b) => a.v - b.v);
    return rest.length ? `体の図。回復の目安: ${text(rest)}。ほかは 100%` : '体の図。回復の目安: どの部位も 100%';
  }
  const lit = list.filter(m => m.v > 0).sort((a, b) => b.v - a.v);
  return lit.length ? `体の図。${text(lit)}` : '体の図。光っている部位はありません';
}

/** その部位が、広く見える向き（自己ベストの演出などで、どちらを見せるか） */
export function sideFor(muscles: readonly Muscle[]): Side {
  const area = (side: Side) => muscles.reduce((sum, m) => sum + (STILL[side].muscles[m]?.area ?? 0), 0);
  return area('back') > area('front') ? 'back' : 'front';
}

export function useReducedMotion(): boolean {
  const [on, setOn] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)'), change = () => setOn(query.matches);
    change(); query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return on;
}

// ---------- 絵 ----------
let asked = false;
/** 残りの絵も、手のあいたときに読んでおく（向きや表示を変えたとき、圏外でも出るように）。自己ベストの前に呼んでおくのもよい */
export function preloadStill(): void {
  if (asked) return;
  asked = true;
  for (const side of SIDES) {
    const parts = Object.keys(STILL[side].muscles).flatMap(m => ['warm', 'hot', 'cool'].map(k => `${side}-${m}-${k}`));
    for (const name of [side, `${side}-dim`, ...parts]) {
      const image = new Image();
      image.fetchPriority = 'low'; image.src = stillUrl(name);
      if (name === side) image.onerror = () => { asked = false; }; // 圏外だった。次の機会に読み直す
    }
  }
}

const place = (b: Box): CSSProperties => ({ position: 'absolute', left: `${b[0]}%`, top: `${b[1]}%`, width: `${b[2]}%`, height: `${b[3]}%`, maxWidth: 'none', pointerEvents: 'none' });

/** 絵を1枚。読めるまでは透明で、読めたら、なめらかに現れる。decoding="sync" は、裏返したときや3Dから戻ったときに、一瞬抜けて見えないように（Safari） */
function Picture(p: { name: string; box: Box; opacity: number; still: boolean; onState?(ok: boolean): void }): JSX.Element {
  const [ready, setReady] = useState(false);
  return <img src={stillUrl(p.name)} alt="" decoding="sync" draggable={false} style={{ ...place(p.box), opacity: ready ? p.opacity : 0, transition: p.still ? 'none' : 'opacity .6s cubic-bezier(.2,.7,.3,1)' }}
    onLoad={() => { setReady(true); p.onState?.(true); }} onError={() => p.onState?.(false)} />;
}

const FLASH_MS = 2300;
/** 自己ベストの光。部位の中を下から上へ光の帯が走り抜けてから、強く灯って、戻る（3Dの flash と同じ時間） */
function Burst(p: { side: Side; muscle: Muscle; art: StillMuscle; still: boolean }): JSX.Element {
  const root = useRef<HTMLDivElement>(null), name = (kind: string) => stillUrl(`${p.side}-${p.muscle}-${kind}`), mask = `url("${name('warm')}")`;
  useEffect(() => {
    const box = root.current;
    if (!box) return;
    let gone = false;
    const images = [...box.querySelectorAll('img')], running: Animation[] = [];
    const play = () => {
      if (gone) return;
      const run = (kind: string, frames: Keyframe[], options: KeyframeAnimationOptions) => { for (const el of box.querySelectorAll(`[data-kind="${kind}"]`)) running.push(el.animate(frames, options)); };
      if (!p.still) run('band', [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 1, transform: 'translateY(-318%)' }], { duration: 700, easing: 'cubic-bezier(.4,.1,.5,1)' });
      const lit = { duration: FLASH_MS, easing: 'linear' };
      run('heat', [{ opacity: 0 }, { opacity: 0.1, offset: 0.2 }, { opacity: 1, offset: 0.33 }, { opacity: 0.9, offset: 0.42 }, { opacity: 0.3, offset: 0.72 }, { opacity: 0 }], lit);
      run('glow', [{ opacity: 0 }, { opacity: 0, offset: 0.2 }, { opacity: 1, offset: 0.34 }, { opacity: 0.35, offset: 0.6 }, { opacity: 0, offset: 0.9 }, { opacity: 0 }], lit);
    };
    // 絵が読めてから始める。読めなくても、待ち続けない
    void Promise.race([Promise.all(images.map(i => i.decode().catch(() => {}))), new Promise(done => { setTimeout(done, 700); })]).then(play);
    return () => { gone = true; for (const a of running) a.cancel(); };
  }, [p.still]);
  const hidden = { opacity: 0, willChange: 'opacity' };
  return (
    <div ref={root} style={{ ...COVER, pointerEvents: 'none' }}>
      <img data-kind="heat" src={name('warm')} alt="" style={{ ...place(p.art.warm), ...hidden }} />
      <img data-kind="heat" src={name('hot')} alt="" style={{ ...place(p.art.hot), ...hidden }} />
      <img data-kind="glow" src={name('hot')} alt="" style={{ ...place(p.art.hot), ...hidden, filter: 'blur(9px) saturate(1.3) brightness(1.15)', mixBlendMode: 'screen' }} />
      <div style={{ ...place(p.art.warm), overflow: 'hidden', maskImage: mask, maskSize: '100% 100%', WebkitMaskImage: mask, WebkitMaskSize: '100% 100%' }}>
        <i data-kind="band" style={{ position: 'absolute', left: 0, right: 0, top: '100%', height: '46%', opacity: 0, willChange: 'transform', background: 'linear-gradient(transparent, rgba(240,80,40,.7) 22%, #ff9a4a 38%, #ffefd0 50%, #ff9a4a 62%, rgba(240,80,40,.7) 78%, transparent)' }} />
      </div>
    </div>
  );
}

const HEAT = 'rgb(238,74,37)', COOL = 'rgb(169,210,255)';

/** 前か後ろの、1面 */
function Face(p: { side: Side; levels: Levels; palette: Palette; selected: Muscle | null; flash: Flash | null; still: boolean; onReady(): void }): JSX.Element {
  const { side, palette } = p, art = STILL[side], rest = palette === 'recovery';
  const [base, setBase] = useState<boolean | null>(null);
  // 一度でも使った絵だけを置く（使わない部位の分は、読み込みを待たせない）
  const used = useRef(new Set<string>()), wants = new Map<string, number>();
  const parts = Object.entries(art.muscles) as [Muscle, NonNullable<typeof art.muscles[Muscle]>][];
  for (const [m] of parts) {
    const v = clean(p.levels[m]);
    wants.set(`${m}-warm`, rest ? 0 : along(CURVES.warm, v));
    wants.set(`${m}-hot`, rest ? 0 : along(CURVES.hot, v));
    wants.set(`${m}-cool`, rest ? along(CURVES.cool, v) : 0);
  }
  wants.set('dim', rest ? 1 : 0);
  for (const [name, v] of wants) if (v > 0) used.current.add(name);
  const [lostParts, setLostParts] = useState<ReadonlySet<string>>(new Set());
  const layer = (name: string, box: Box) => used.current.has(name) && (
    <Picture key={name} name={`${side}-${name}`} box={box} opacity={wants.get(name) ?? 0} still={p.still}
      onState={ok => { if (!ok) setLostParts(s => new Set(s).add(name)); }} />
  );
  const chosen = p.selected && art.muscles[p.selected]?.path, last = useRef('');
  if (chosen) last.current = chosen;
  const drawn = base !== true; // 絵が読めるまで・読めないときは、輪郭の図で代わりをする
  return (
    <>
      <Picture name={side} box={art.base} opacity={1} still={p.still} onState={ok => { setBase(ok); p.onReady(); }} />
      {layer('dim', art.dim)}
      {parts.map(([m, a]) => (['cool', 'warm', 'hot'] as const).map(kind => layer(`${m}-${kind}`, a[kind])))}
      {p.flash && parts.map(([m, a]) => p.flash?.muscles.includes(m) && <Burst key={`${p.flash.key}-${m}`} side={side} muscle={m} art={a} still={p.still} />)}
      <svg viewBox={`0 0 ${FRAME.width} ${FRAME.height}`} style={COVER} aria-hidden="true">
        <path d={art.outline} data-part="" fill="rgb(38,104,214)" stroke={COOL} strokeWidth={2} style={{ opacity: drawn ? 0.4 : 0, transition: 'opacity .5s' }} />
        {parts.map(([m, a]) => {
          const show = drawn || lostParts.has(rest ? `${m}-cool` : `${m}-warm`);
          return <path key={m} d={a.path} data-part={m} fill={rest ? COOL : HEAT} style={{ opacity: show ? clean(p.levels[m]) * 0.85 : 0, transition: 'opacity .5s' }} />;
        })}
      </svg>
      {/* 選んだ部位: ほかを沈めて、その部位を少し明るく（ぼかしは svg 全体に掛ける。Safari は、中の g には掛けられない） */}
      <svg viewBox={`0 0 ${FRAME.width} ${FRAME.height}`} aria-hidden="true" style={{ ...COVER, opacity: chosen ? 1 : 0, transition: p.still ? 'none' : 'opacity .25s', pointerEvents: 'none', filter: 'blur(2.5px)' }}>
        <path d={art.outline + last.current} fillRule="evenodd" fill="rgba(4,18,46,.34)" />
        <path d={last.current} fill="rgba(190,225,255,.12)" />
      </svg>
    </>
  );
}

/** 脊柱起立筋の輪郭の、上から何割の所に、僧帽筋の下の先（細くとがる手前）があるか */
const TIP = 0.49;
/**
 * 押した所の部位。部位の上でなければ、22px 以内（当たりの幅 44px）で、いちばん近い部位。体の外は undefined。
 * 脊柱起立筋の輪郭は、僧帽筋・広背筋の上に重なっている。下の半分（腰）は脊柱起立筋。上の半分は、いま見えているほう（3Dの体の opensSpine と同じ考え）
 */
function partAt(root: Element, x: number, y: number, levels: Levels, palette: Palette): Muscle | null | undefined {
  const at = (dx: number, dy: number) => {
    const hit = document.elementFromPoint(x + dx, y + dy);
    if (!hit || !root.contains(hit)) return null;
    const part = hit.getAttribute('data-part'), box = hit.getBoundingClientRect();
    if (part !== 'erector' || y + dy > box.top + box.height * TIP) return part;
    const own = document.elementsFromPoint(x + dx, y + dy).find(e => e !== hit && e.parentNode === hit.parentNode)?.getAttribute('data-part');
    if (!own) return part;
    const more = clean(levels.erector) - clean(levels[own as Muscle]);
    return (palette === 'recovery' ? Math.abs(more) : more) > SEEN ? part : own; // 負荷の光は明るいほうが、回復の色は差があれば脊柱起立筋が見える
  };
  const here = at(0, 0);
  if (here) return here as Muscle;
  for (const r of [7, 14, 21]) {
    for (let k = 0; k < 12; k++) { const near = at(Math.cos(k * Math.PI / 6) * r, Math.sin(k * Math.PI / 6) * r); if (near) return near as Muscle; }
  }
  return here === '' ? null : undefined;
}

/** 自己ベストの光。key が変わるたびに1回光る（渡したまま出したときも、1回光る） */
export interface Flash { muscles: readonly Muscle[]; key: number }

export interface StillProps {
  levels: Levels;
  palette?: Palette;
  side: Side;
  /** 部位を押した（体の、光る部位でない所は null。体の外は呼ばない）。渡さなければ、押せない */
  onPick?(m: Muscle | null): void;
  selected?: Muscle | null;
  flash?: Flash | null;
}

/** 体だけ（読み上げの説明なし）。AvatarView は、これを3Dの下に敷く。asleep は、3Dを見せている間（自己ベストの光を出さない） */
export function StillBody(p: StillProps & { asleep?: boolean }): JSX.Element {
  // 新しい key のときだけ光らせて、終わったら片付ける
  const [burst, setBurst] = useState<Flash | null>(null), key = p.flash?.key, flash = useRef(p.flash);
  flash.current = p.flash;
  useEffect(() => {
    if (key === undefined || p.asleep) { setBurst(null); return; }
    setBurst(flash.current ?? null);
    const timer = setTimeout(() => setBurst(null), FLASH_MS + 1000);
    return () => clearTimeout(timer);
  }, [key]);
  const still = useReducedMotion(), root = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false), shown = useRef(new Set<Side>());
  shown.current.add(p.side);
  if (ready) for (const s of SIDES) shown.current.add(s);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(preloadStill, 1500);
    return () => clearTimeout(timer);
  }, [ready]);
  const pick = (e: MouseEvent) => {
    const part = root.current ? partAt(root.current, e.clientX, e.clientY, p.levels, p.palette ?? 'load') : undefined;
    if (part !== undefined) p.onPick?.(part);
  };
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', aspectRatio: `${FRAME.width} / ${FRAME.height}`, containerType: 'size' }}>
      <div ref={root} onClick={p.onPick && pick} style={{
        position: 'absolute', inset: 0, margin: 'auto', width: `min(100cqw, 100cqh * ${FRAME.width} / ${FRAME.height})`, aspectRatio: `${FRAME.width} / ${FRAME.height}`,
        perspective: '1100px', pointerEvents: p.onPick ? 'auto' : 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', WebkitTapHighlightColor: 'transparent',
      }}>
        {/* 裏返す: 見せていた面が横を向ききってから、次の面が出てくる（backface-visibility は、Safari で効かないことがある） */}
        {SIDES.map(s => (
          <div key={s} style={{
            ...COVER, pointerEvents: s === p.side ? 'inherit' : 'none', visibility: s === p.side ? 'visible' : 'hidden', transform: `rotateY(${s === p.side ? 0 : s === 'back' ? -90 : 90}deg)`,
            transition: still ? 'none' : s === p.side ? 'transform .32s cubic-bezier(.1,.7,.3,1) .2s, visibility 0s .2s' : 'transform .2s cubic-bezier(.5,0,.9,.5), visibility 0s .2s',
          }}>
            {shown.current.has(s) && <Face side={s} levels={p.levels} palette={p.palette ?? 'load'} selected={p.selected ?? null} flash={s === p.side ? burst : null} still={still} onReady={() => setReady(true)} />}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * 静止画の体。大きさは className で決める（渡さなければ、置いた所いっぱい）。体は、その中に収まる大きさで、真ん中に出る。
 * 幅だけを決めたときは、体の縦横の比（600:1380）で高さが決まる
 */
export function AvatarStill({ className, ...p }: StillProps & { className?: string }): JSX.Element {
  return (
    <div className={className} style={className ? undefined : { width: '100%', height: '100%' }} role="img" aria-label={describeLevels(p.levels, p.palette ?? 'load')}>
      <StillBody {...p} />
    </div>
  );
}
