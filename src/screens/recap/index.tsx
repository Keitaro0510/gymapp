// 月・年のふり返り（全画面）。1枚に1つのことだけを、大きく見せる。
// 同じ体と同じ水の中を、めくるのに合わせて、写す場所が動いていく（stage.ts）。最後は、記録の初日からの早送り（replay.tsx）
import './recap.css';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { AvatarStill, preloadStill, type Flash } from '../../avatar/avatar-still.tsx';
import type { Levels } from '../../coach/types.ts';
import type { Muscle } from '../../muscles.ts';
import { closeOverlay } from '../../navigation.ts';
import { Empty, GhostButton, Icon, SubPage, useActive, useAppState, useNow, Water } from '../../react/index.ts';
import { reducedMotion } from '../calendar/swipe.ts';
import { Drops, Hero, Notes, numberWidth, Scene } from './parts.tsx';
import { Replay, type Look } from './replay.tsx';
import { makeStory, SHOTS, sideOf, spotOf, YEAR_COVER, type Shot, type Side, type Story } from './scenes.ts';
import { BODY, project, Stage } from './stage.ts';

/**
 * 中身が同じなら、前のものを使い続ける。
 * 同期が終わるたびに記録は作り直される（アプリに戻ったとき・電波がもどったとき）ので、そのまま渡すと、早送りが最初からやり直しになる
 */
function useSame<T>(value: T): T {
  const [kept, setKept] = useState(value);
  if (kept === value || JSON.stringify(kept) === JSON.stringify(value)) return kept;
  setKept(value);
  return value;
}

export function RecapPage({ period, start }: { period: 'month' | 'year'; start: string }) {
  const { workouts, partsByName } = useAppState(), today = useNow();
  const story = useSame(useMemo(() => makeStory(workouts, partsByName, period, start, today), [workouts, partsByName, period, start, today]));
  if (!story) {
    return (
      <SubPage title="ふり返り" onClose={closeOverlay}>
        <Empty title="この期間の記録はありません" body={period === 'month' ? '記録のある月を選ぶと、ふり返りが見られます。' : '記録のある年を選ぶと、ふり返りが見られます。'} action={{ label: 'カレンダーにもどる', onClick: closeOverlay }} />
      </SubPage>
    );
  }
  return <SubPage bare title={`${story.name}のふり返り`} onClose={closeOverlay} className="recap"><Show key={story.period + story.recap.start.getTime()} story={story} today={today} /></SubPage>;
}

const NONE: Levels = {};
/** 水の中を、ゆっくり上がる泡（場所と速さは、いつも同じ） */
const BUBBLES: readonly CSSProperties[] = Array.from({ length: 12 }, (_, i) => {
  const size = 3 + (i * 5) % 6;
  return { left: `${(i * 37 + 9) % 97}%`, width: size, height: size, animationDuration: `${10 + (i * 3) % 8}s`, animationDelay: `${-(i * 23) % 17}s` };
});

function Show({ story, today }: { story: Story; today: Date }) {
  const { scenes, growth, most, muscles } = story, n = scenes.length;
  const [page, setPage] = useState(0);
  const [stage] = useState(() => new Stage({ onPage: setPage, reduced: reducedMotion }));
  const [liftAt, setLiftAt] = useState(0);       // 伸びた種目の、何番目を見せているか
  const [picked, setPicked] = useState<Muscle | null>(null); // 部位の場面で、押した部位
  const [face, setFace] = useState<Side | null>(null);       // 体を押して、裏返した向き
  const [play, setPlay] = useState<Look>({ levels: NONE, side: 'front', lit: false });
  const [behind, setBehind] = useState<HTMLElement | null>(null); // 早送りの月の数字を置く、体の後ろの層
  const kind = scenes[Math.min(page, n - 1)] ?? 'cover', lift = growth[liftAt % Math.max(1, growth.length)];
  const top = muscles.find(m => m.id === picked) ?? muscles[0];

  // 場面ごとの写し方
  const year = story.period === 'year';
  const shots = useMemo(() => scenes.map((s): Shot => {
    if (s === 'growth') return lift?.shot ?? SHOTS.muscle;
    if (s === 'most') return most?.shot ?? SHOTS.muscle;
    return s === 'cover' && year ? YEAR_COVER : SHOTS[s];
  }), [scenes, lift, most, year]);
  useLayoutEffect(() => stage.setShots(shots), [stage, shots]);

  const root = useRef<HTMLDivElement>(null), safe = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null), turn = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLDivElement>(null), front = useRef<HTMLDivElement>(null), shade = useRef<HTMLDivElement>(null), dot = useRef<HTMLElement>(null), title = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (!root.current || !safe.current || !body.current || !turn.current || !back.current || !front.current || !shade.current || !dot.current) return;
    // 開いた瞬間は水でいっぱい。引いていくと、表紙が現れる
    if (!reducedMotion()) { stage.fill(0, 1.04); setTimeout(() => stage.fill(0, SHOTS.cover.water), 260); }
    return stage.mount(root.current, safe.current, { body: body.current, turn: turn.current, back: back.current, front: front.current, shade: shade.current, dot: dot.current });
  }, [stage]);
  useLayoutEffect(() => (title.current ? stage.page(title.current, 0) : undefined), [stage]);
  useLayoutEffect(() => (behind ? stage.page(behind, n - 1) : undefined), [stage, behind, n]);
  useEffect(() => { preloadStill(); }, []);

  const go = useCallback((by: 1 | -1): void => stage.swipe.go(stage.swipe.page + by), [stage]);
  const onTop = useActive(); // 上に別の画面が重なっていない
  useEffect(() => {
    if (!onTop) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onTop, go]);

  // ---------- 体の光り方と向き ----------
  const look: { levels: Levels; side: Side } = kind === 'growth' && lift ? lift : kind === 'most' && most ? most
    : kind === 'muscle' ? { levels: story.muscleLevels, side: face ?? (top ? sideOf(top.id) : 'front') }
      : kind === 'replay' ? { levels: play.levels, side: play.lit && face ? face : play.side } : { levels: NONE, side: 'front' };
  // 伸びた種目は、寄ったところで、その部位を光が走る（自己ベストと同じ光）
  const [flash, setFlash] = useState<Flash | null>(null), hot = kind === 'growth' ? lift?.primary ?? null : null, liftName = lift?.name;
  useEffect(() => {
    if (!hot || reducedMotion()) return;
    const timer = setTimeout(() => setFlash(f => ({ muscles: [hot], key: (f?.key ?? 0) + 1 })), 480);
    return () => clearTimeout(timer);
  }, [hot, liftName]);
  const onLook = useCallback((look: Look): void => { setPlay(look); if (!look.lit) setFace(null); }, []);

  // ---------- 押す ----------
  const own = useRef(false); // 体が受けた
  const onPick = (m: Muscle | null): void => {
    own.current = true;
    if (kind === 'replay') setFace(f => ((f ?? play.side) === 'front' ? 'back' : 'front'));
    else if (m && muscles.some(x => x.id === m)) { setPicked(m); setFace(look.side); } // 押した向きのまま見せる
    else setFace(look.side === 'front' ? 'back' : 'front');
  };
  const onTap = (e: MouseEvent<HTMLDivElement>): void => {
    if (own.current) { own.current = false; return; }
    if ((e.target as Element).closest('button,[role=slider]') || kind === 'replay') return;
    const box = e.currentTarget.getBoundingClientRect();
    go(e.clientX - box.left < box.width * .25 ? -1 : 1);
  };

  const touch = (kind === 'muscle' || kind === 'replay' && play.lit) ? onPick : undefined;
  const start = story.recap.start, y = String(start.getFullYear()), big = year ? [y.slice(0, 2), y.slice(2)] : [String(start.getMonth() + 1)];
  return (
    <div ref={root} className="recap-stage" data-busy="" onClick={onTap} data-scene={kind}>
      {/* 体と光は、わざと画面の外まで広げて、舞台で切り取る（data-scroll-x は、横にはみ出してよい印） */}
      <div className="recap-light" data-scroll-x="" aria-hidden="true"><i /><i /><i /></div>
      <div ref={safe} className="recap-safe" aria-hidden="true" />
      <p ref={title} className={`recap-title num ${story.period}`} aria-hidden="true">{big.map((b, i) => <b key={i} style={{ '--chars': numberWidth(b) } as CSSProperties}>{b}</b>)}</p>
      <div ref={setBehind} className="recap-behind" />
      <Water ref={back} level={0} className="recap-water back" />
      <div ref={body} className="recap-body" data-scroll-x="" style={{ height: `${BODY * 100}%` }}>
        <div ref={turn} className="recap-turn"><div className="recap-float">
          <AvatarStill levels={look.levels} side={look.side} onPick={touch} selected={kind === 'muscle' ? picked : null} flash={kind === 'growth' ? flash : null} />
        </div></div>
      </div>
      <Water ref={front} level={0} className="recap-water front" />
      <div className="recap-bubbles" aria-hidden="true">{BUBBLES.map((style, i) => <i key={i} style={style} />)}</div>
      <div ref={shade} className="recap-shade" aria-hidden="true" />

      {scenes.map((s, i) => {
        const p = { stage, index: i, active: page === i };
        switch (s) {
          case 'cover': return (
            <Scene key={s} {...p} label={`${story.name}のふり返り`} className="cover">
              <h2>{story.name}の<br />ふり返り</h2>
              <p className="recap-cap">{story.spanText}</p>
            </Scene>
          );
          case 'days': return <DaysScene key={s} {...p} story={story} />;
          case 'weight': return (
            <Scene key={s} {...p} label="合計の重さ" className="deep">
              <p className="recap-cap">動かした重さの合計</p>
              <Hero value={story.weight.number} decimals={story.weight.decimals} unit={story.weight.unit} active={p.active} ms={1700} />
              <Notes lines={story.weight.notes} active={p.active} />
            </Scene>
          );
          case 'reps': return (
            <Scene key={s} {...p} label="合計の回数" className="deep">
              <p className="recap-cap">くり返した数の合計</p>
              <Hero value={story.recap.reps} unit="レップ" active={p.active} ms={1700} room={130} />
              <Notes lines={story.repsNotes} active={p.active} />
            </Scene>
          );
          case 'growth': return lift && (
            <Scene key={s} {...p} label="伸びた種目" className="low">
              <p className="recap-cap">{liftAt % growth.length ? `伸びた種目の${liftAt % growth.length + 1}番目` : 'いちばん伸びた種目'}</p>
              <Name key={`name-${lift.name}`}>{lift.name}</Name>
              <Hero key={`gain-${lift.name}`} value={Number(lift.number.slice(1))} decimals={lift.number.split('.')[1]?.length ?? 0} sign="+" unit="kg" active={p.active} ms={900} max={150} />
              <Notes lines={[`${lift.from} から ${lift.to} へ（${lift.on}）`]} active={p.active} />
              {growth.length > 1 && <GhostButton small className="recap-more" onClick={() => setLiftAt(a => (a + 1) % growth.length)}>ほかの種目も見る</GhostButton>}
            </Scene>
          );
          case 'most': return most && (
            <Scene key={s} {...p} label="いちばんやった種目" className="low">
              <p className="recap-cap">いちばんやった種目</p>
              <Name>{most.name}</Name>
              <Hero value={most.sets} unit="セット" active={p.active} ms={900} max={150} />
            </Scene>
          );
          case 'muscle': return top && (
            <Scene key={s} {...p} label="よく鍛えた部位" className="low">
              <p className="recap-cap">{top === muscles[0] ? 'いちばん鍛えた部位' : `${muscles.indexOf(top) + 1}番目に鍛えた部位`}</p>
              <Name key={`name-${top.id}`}>{top.label}</Name>
              <Hero key={`share-${top.id}`} value={top.percent} unit="%" active={p.active} ms={700} max={150} />
              <Notes lines={['体を押すと、ほかの部位も']} active={p.active} />
              {p.active && <Leader key={`line-${top.id}-${look.side}`} stage={stage} muscle={top.id} side={look.side} />}
            </Scene>
          );
          case 'replay': return <Replay key={s} {...p} story={story} today={today} behind={behind} onLook={onLook} onClose={closeOverlay} />;
        }
      })}

      <div className="recap-dots">
        {scenes.map(s => <i key={s} />)}<b ref={dot} />
        <span className="sr-only" aria-live="polite">{n}枚のうち{page + 1}枚目</span>
      </div>
      <button type="button" className="recap-next pm" data-on={page < n - 1 || undefined} inert={page >= n - 1} aria-label="次へ" onClick={() => go(1)}><Icon name="next" size={28} /></button>
    </div>
  );
}

function DaysScene({ stage, index, active, story }: { stage: Stage; index: number; active: boolean; story: Story }) {
  const [count, setCount] = useState(0), n = story.recap.days;
  return (
    <Scene stage={stage} index={index} active={active} label="トレーニングした日数" className="days">
      <Drops stage={stage} index={index} active={active} weekdays={story.weekdays} level={SHOTS.days.water} onCount={setCount} />
      <p className="recap-cap">トレーニングした日</p>
      <Hero value={count} goal={n} unit="日" active={active} ms={0} />
      <Notes lines={story.daysNotes} active={active && count === n} />
    </Scene>
  );
}

/** 種目・部位の名前。長い名前は、1行に入る大きさまで縮める */
const Name = ({ children }: { children: string }) => <h2 className="recap-name" style={{ '--len': children.length } as CSSProperties}>{children}</h2>;

/** 部位の名前から、体のその部位へ引く線 */
function Leader({ stage, muscle, side }: { stage: Stage; muscle: Muscle; side: Side }) {
  const ref = useRef<SVGSVGElement>(null), [line, setLine] = useState<{ d: string; x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const cap = ref.current?.parentElement?.querySelector<HTMLElement>('.recap-cap'), spot = spotOf(muscle, side);
    if (!cap || !spot) return;
    const tip = project(SHOTS.muscle, stage.view, spot), y = cap.offsetTop - 10, bend = Math.min(24 + cap.offsetWidth, tip.x - 14);
    if (tip.y > y - 16) return; // 字より下の部位は、光だけで見せる
    const far = Math.hypot(tip.x - bend, tip.y - y), k = 1 - 5.5 / far;
    setLine({ d: `M24 ${y}H${bend.toFixed(1)}L${(bend + (tip.x - bend) * k).toFixed(1)} ${(y + (tip.y - y) * k).toFixed(1)}`, ...tip });
  }, [stage, muscle, side]);
  return <svg ref={ref} className="recap-leader" aria-hidden="true">{line && <><path d={line.d} pathLength={1} /><circle cx={line.x} cy={line.y} r={5.5} /></>}</svg>;
}
