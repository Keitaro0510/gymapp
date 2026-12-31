// 最後の場面: 記録の初日から今日までを、体が早送りで光って見せる。
// 体の後ろで月の数字が進み、下の波形が週ごとの量。なぞると、その週の体になる。終わると、足元から順に全身がともる
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Levels } from '../../coach/types.ts';
import type { Muscle } from '../../muscles.ts';
import { GhostButton } from '../../react/index.ts';
import { periodStart } from '../../stats.ts';
import { reducedMotion } from '../calendar/swipe.ts';
import { numberWidth, Scene } from './parts.tsx';
import { closing, pace, paceBack, replayMs, replaySide, type Side, type Story } from './scenes.ts';
import type { Stage } from './stage.ts';

/** いま見せているもの。start は始まる前、end は全身がともった終わり、数は週の番号 */
type At = 'start' | number | 'end';

/** 体に見せるもの。lit は、終わって全身がともったあと（体を押して、裏返せる） */
export interface Look { levels: Levels; side: Side; lit: boolean }

/** 始まる前に、暗い体で待つ時間・最後の週で止まる時間・全身がともる1段ごとの間・裏返るまでの間（ミリ秒） */
const WAIT_MS = 1100, HOLD_MS = 450, RISE_MS = 150, TURN_MS = 4200;
/** 全身がともる順（足元から） */
const RISE: readonly (readonly Muscle[])[] = [
  ['calves'], ['hamstrings', 'quads'], ['glutes', 'abs', 'forearm', 'erector'], ['lats', 'biceps', 'triceps'], ['chest', 'upper_back'], ['delt_front', 'delt_side', 'delt_rear'],
];

const dayText = (d: Date): string => `${d.getMonth() + 1}月${d.getDate()}日`;

export function Replay({ stage, index, active, story, today, behind, onLook, onClose }: {
  stage: Stage; index: number; active: boolean; story: Story; today: Date;
  /** 体の後ろの層（月の大きな数字を置く） */
  behind: HTMLElement | null;
  onLook(look: Look): void; onClose(): void;
}) {
  const { frames, first, final, week } = story.replay, n = frames.length, total = frames.at(-1), ms = replayMs(n);
  const [at, setAt] = useState<At>(() => (reducedMotion() ? 'end' : 'start'));
  const [risen, setRisen] = useState(() => (reducedMotion() ? RISE.length : 0)); // 終わりに、何段目までともったか
  const [turned, setTurned] = useState(false); // 終わったあと、ゆっくり裏返る
  const [done, setDone] = useState(reducedMotion); // 一度、最後まで見た（ボタンを出す。なぞって戻っても、出したままにする）
  const [run, setRun] = useState(0);           // もう一度見るたびに増える
  const wave = useRef<HTMLDivElement>(null), played = useRef<HTMLSpanElement>(null), playedIn = useRef<HTMLSpanElement>(null), head = useRef<HTMLElement>(null);
  const days = useRef<HTMLElement>(null), weight = useRef<HTMLElement>(null);
  const clock = useRef({ at: 0, holding: false }); // 進んだミリ秒と、自分で動かしているか
  const inKg = (total?.volume ?? 0) < 1000;

  /** 進み具合（0〜1）を、波形・数字・水に描く（毎フレーム。React を通さない） */
  const seek = useCallback((p: number): void => {
    const px = (v: number): string => `translateX(${(v * 100).toFixed(2)}%)`;
    if (played.current) played.current.style.transform = px(p - 1);
    if (playedIn.current) playedIn.current.style.transform = px(1 - p);
    if (head.current) head.current.style.transform = px(p);
    const k = Math.min(n - 1, Math.floor(p * n)), t = p * n - k, a = frames[k - 1], b = frames[k];
    if (!b) return;
    const d = Math.floor((a?.days ?? 0) + (b.days - (a?.days ?? 0)) * t + 1e-6), v = (a?.volume ?? 0) + (b.volume - (a?.volume ?? 0)) * t;
    if (days.current) days.current.textContent = String(d);
    if (weight.current) weight.current.textContent = inKg ? Math.round(v).toLocaleString('ja-JP') : (v / 1000).toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    stage.fill(index, p <= 0 ? -.03 : .05 + .33 * (total?.volume ? v / total.volume : total?.days ? d / total.days : 0));
  }, [frames, n, total, inKg, stage, index]);

  // 体の光り方
  useLayoutEffect(() => {
    if (at === 'end') {
      const lit = Object.fromEntries(RISE.slice(0, risen).flat().filter(m => final[m]).map(m => [m, final[m]])) as Levels;
      onLook({ levels: lit, side: turned ? 'back' : 'front', lit: risen >= RISE.length });
    } else onLook({ levels: typeof at === 'number' ? frames[at]?.levels ?? {} : {}, side: typeof at === 'number' ? replaySide(at / n, ms) : 'front', lit: false });
  }, [at, risen, turned, final, frames, n, ms, onLook]);

  // 進める
  useLayoutEffect(() => { seek(reducedMotion() ? 1 : 0); }, [seek]);
  useEffect(() => {
    if (reducedMotion()) return;
    clock.current = { at: 0, holding: false };
    setAt('start');
    setRisen(0);
    setTurned(false);
    setDone(false);
    seek(0);
    if (!active) return;
    let raf = 0, prev = performance.now(), wait = WAIT_MS;
    const step = (now: number): void => {
      const dt = Math.min(80, now - prev), c = clock.current;
      prev = now;
      raf = requestAnimationFrame(step);
      if (c.holding) { wait = 0; return; }
      if (wait > 0) { wait -= dt; return; }
      c.at += dt;
      const p = pace(Math.min(1, c.at / ms));
      seek(p);
      if (c.at < ms + HOLD_MS) { setAt(Math.min(n - 1, Math.floor(p * n))); return; }
      cancelAnimationFrame(raf);
      setAt('end');
      setDone(true);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [active, run, n, ms, seek]);

  // 終わり: 足元から順にともり、しばらくすると、ゆっくり裏返って背中も見せる
  const ended = at === 'end';
  useEffect(() => {
    if (!ended || !active || reducedMotion()) return;
    const timers = RISE.map((_, i) => setTimeout(() => setRisen(i + 1), 320 + i * RISE_MS));
    const turn = setInterval(() => setTurned(t => !t), TURN_MS);
    return () => { timers.forEach(clearTimeout); clearInterval(turn); };
  }, [ended, active]);

  // ---------- なぞる ----------
  const scrub = (e: PointerEvent): void => {
    const box = wave.current?.getBoundingClientRect();
    if (!box) return;
    const p = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    clock.current.at = paceBack(p) * ms;
    seek(p);
    setAt(done && p > .985 ? 'end' : Math.min(n - 1, Math.floor(p * n))); // 終わったあとは、右の端で、全身がともった姿にもどる
  };
  const hold = (e: PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    clock.current.holding = true;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* もう離している */ }
    scrub(e);
  };
  const release = (): void => { clock.current.holding = false; }; // 途中なら、そこから続きが進む
  const onKey = (e: KeyboardEvent): void => {
    const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    e.stopPropagation();
    clock.current.holding = true; // 自分で動かしている間は、勝手に進めない
    const to = Math.max(0, (typeof at === 'number' ? at : ended ? n : -1) + by);
    seek(Math.min(1, (to + 1) / n));
    setAt(to < n ? to : done ? 'end' : n - 1);
  };

  const i = at === 'start' ? 0 : ended ? n - 1 : at, frame = frames[i];
  const shown = at === 'start' ? first : frame?.date ?? first, end = closing(story, today);
  const monday = frame && periodStart('week', frame.date), from = monday && monday > first ? monday : first;
  // 体の後ろの数字: 月 → 終わりに、次の年（次の月）へ
  const big = ended && end.next ? end.next : { text: String(shown.getMonth() + 1), unit: '月', year: shown.getFullYear(), order: shown.getFullYear() * 12 + shown.getMonth() };
  return (
    <Scene stage={stage} index={index} active={active} label="記録の初日から今日まで" className="replay">
      {behind && createPortal(<BigRoll {...big} />, behind)}
      <div className="replay-foot" data-end={done || undefined}>
        <p className="replay-say" data-on={at === 'start' || ended || undefined}>{ended ? end.text : `${dayText(first)}、最初の記録`}</p>
        <div className="replay-sums">
          <p><b ref={days} className="num">0</b><small>日</small></p>
          {total && total.volume > 0 && <p><b ref={weight} className="num">0</b><small>{inKg ? 'kg' : 't'}</small></p>}
        </div>
        <div
          ref={wave} className="replay-wave" data-drag="" data-scroll-x="" role="slider" tabIndex={0} aria-label="週" aria-valuemin={1} aria-valuemax={n} aria-valuenow={i + 1}
          aria-valuetext={ended ? '全部' : `${dayText(from)}の週、${frame?.days ?? 0}日目まで`} onPointerDown={hold} onPointerMove={e => { if (clock.current.holding && e.buttons) scrub(e); }}
          onPointerUp={release} onPointerCancel={release} onKeyDown={onKey}
        >
          <Bars week={week} />
          <span ref={played} className="replay-played"><span ref={playedIn}><Bars week={week} /></span></span>
          <i ref={head} className="replay-now"><i /></i>
        </div>
        <div className="replay-ends" inert={!done}>
          <GhostButton small icon="refresh" onClick={() => setRun(r => r + 1)}>もう一度</GhostButton>
          <GhostButton small onClick={onClose}>とじる</GhostButton>
        </div>
      </div>
    </Scene>
  );
}

interface Big { text: string; unit: string; year: number | null; /** 大きいほど後（入れ替わる向きを決める） */ order: number }

/** 体の後ろの、大きな数字。進むと、前の数字が上へ抜けて、次が下から入る（もどすと、逆） */
function BigRoll(p: Big) {
  const [pair, setPair] = useState<{ now: Big & { n: number }; gone: (Big & { n: number }) | null }>({ now: { ...p, n: 0 }, gone: null });
  if (pair.now.text !== p.text || pair.now.order !== p.order) setPair({ now: { ...p, n: pair.now.n + 1 }, gone: pair.now });
  const { now, gone } = pair, back = gone !== null && gone.order > now.order;
  const one = (b: Big & { n: number }, move: 'in' | 'out') => (
    <b key={b.n} className={`num ${move}`} data-back={back || undefined} style={{ '--chars': numberWidth(b.text) } as CSSProperties}>{b.text}<small>{b.unit}</small></b>
  );
  return (
    <div className="recap-roll" aria-hidden="true">
      <small className="recap-roll-year">{now.year === null ? '' : `${now.year}年`}</small>
      <div>{gone && one(gone, 'out')}{one(now, 'in')}</div>
    </div>
  );
}

/** 週ごとの量の棒。1つの絵にまとめて、幅に合わせて伸ばす */
function Bars({ week }: { week: readonly number[] }) {
  const n = week.length, gap = n > 60 ? .4 : .34;
  return (
    <svg viewBox={`0 0 ${n} 1`} preserveAspectRatio="none" aria-hidden="true">
      {week.map((v, i) => { const h = v > 0 ? .1 + .9 * v : .045; return <rect key={i} x={i + gap / 2} width={1 - gap} y={(1 - h) / 2} height={h} />; })}
    </svg>
  );
}
