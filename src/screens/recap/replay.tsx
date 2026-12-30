// 最後の場面: 記録の初日から今日までを、体が早送りで光って見せる。
// 下の波形は、週ごとの量。なぞると、その週の体になる
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Levels } from '../../coach/types.ts';
import { BigNumber, GhostButton } from '../../react/index.ts';
import { addDays, periodStart } from '../../stats.ts';
import { reducedMotion, Scene } from './parts.tsx';
import { closingText, replayMs, replaySide, type Side, type Story } from './scenes.ts';
import type { Stage } from './stage.ts';

/** いま見せているもの。start は始まる前、end は全部がともった終わり、数は週の番号 */
type At = 'start' | number | 'end';

/** 始まる前に、暗い体で待つ時間と、最後の週から全部がともるまでの間（ミリ秒） */
const WAIT_MS = 900, HOLD_MS = 520;

const dayText = (d: Date): string => `${d.getMonth() + 1}月${d.getDate()}日`;

export function Replay({ stage, index, active, story, today, onLook, onClose }: {
  stage: Stage; index: number; active: boolean; story: Story; today: Date; onLook(levels: Levels, side: Side, lit: boolean): void; onClose(): void;
}) {
  const { frames, first, last, final, week } = story.replay, n = frames.length, total = frames.at(-1);
  const [at, setAt] = useState<At>(() => (reducedMotion() ? 'end' : 'start'));
  /** 見始めるたびに増える（もう一度） */
  const [run, setRun] = useState(0);
  const played = useRef<HTMLSpanElement>(null), playedIn = useRef<HTMLSpanElement>(null), head = useRef<HTMLElement>(null), wave = useRef<HTMLDivElement>(null);
  const clock = useRef<{ at: number; holding: boolean }>({ at: 0, holding: false }); // 進んだミリ秒
  const ms = replayMs(n);

  /** 波形の、明るい側の右の端（0〜1） */
  const seek = useCallback((p: number): void => {
    const gone = `${((1 - p) * -100).toFixed(2)}%`;
    if (played.current) played.current.style.transform = `translateX(${gone})`;
    if (playedIn.current) playedIn.current.style.transform = `translateX(${((1 - p) * 100).toFixed(2)}%)`;
    if (head.current) head.current.style.transform = `translateX(${(p * 100).toFixed(2)}%)`;
  }, []);

  // ---------- 見た目に反映する ----------
  useLayoutEffect(() => {
    const p = at === 'start' ? 0 : at === 'end' ? 1 : (at + 1) / n, frame = typeof at === 'number' ? frames[at] : null;
    onLook(at === 'end' ? final : frame?.levels ?? {}, typeof at === 'number' ? replaySide(at / n, ms) : 'front', at === 'end');
    const grown = at === 'end' ? 1 : frame && total?.volume ? frame.volume / total.volume : frame && total?.days ? frame.days / total.days : 0;
    stage.fill(index, at === 'start' ? -.02 : .06 + .5 * grown);
    if (at === 'start' || at === 'end' || clock.current.holding || reducedMotion()) seek(p);
  }, [at, n, ms, frames, final, total, onLook, stage, index, seek]);

  // ---------- 進める ----------
  useEffect(() => {
    if (!active || reducedMotion()) return;
    clock.current = { at: 0, holding: false };
    setAt('start');
    let raf = 0, prev = performance.now(), wait = WAIT_MS;
    const step = (t: number): void => {
      const dt = Math.min(80, t - prev);
      prev = t;
      const c = clock.current;
      if (c.holding) { raf = requestAnimationFrame(step); return; }
      if (wait > 0) { wait -= dt; raf = requestAnimationFrame(step); return; }
      c.at += dt;
      const p = c.at / ms;
      if (p < 1) { seek(p); setAt(Math.min(n - 1, Math.floor(p * n))); }
      else if (c.at < ms + HOLD_MS) seek(1);
      else { setAt('end'); return; }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [active, run, n, ms, seek]);

  // ---------- なぞる ----------
  const scrub = (e: PointerEvent): void => {
    const box = wave.current?.getBoundingClientRect();
    if (!box) return;
    const p = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    clock.current.at = p * ms;
    seek(p);
    setAt(Math.min(n - 1, Math.floor(p * n)));
  };
  const hold = (e: PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    e.stopPropagation(); // めくる動きに渡さない
    clock.current.holding = true;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* もう離している */ }
    scrub(e);
  };
  const release = (): void => { clock.current.holding = false; };
  const onKey = (e: KeyboardEvent): void => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.stopPropagation();
    clock.current.holding = true; // 自分で動かしている間は、勝手に進めない
    setAt(a => Math.min(n - 1, Math.max(0, (typeof a === 'number' ? a : a === 'end' ? n : -1) + step)));
  };

  const i = at === 'start' ? 0 : at === 'end' ? n - 1 : at, frame = frames[i], ended = at === 'end';
  const shown = at === 'start' ? first : frame?.date ?? last;
  const monday = frame && periodStart('week', frame.date), from = monday && monday > first ? monday : first;
  return (
    <Scene stage={stage} index={index} active={active} label="記録の初日から今日まで" className="replay">
      <div className="replay-head">
        <p className="replay-month"><BigNumber value={shown.getMonth() + 1} className="text-[92px]" /><span><b>月</b><small>{shown.getFullYear()}年</small></span></p>
        <p className="replay-say" data-on={at === 'start' || ended || undefined}>
          {ended ? closingText(story, today) : `${dayText(first)}、最初の記録`}
        </p>
      </div>
      <div className="replay-foot">
        <div className="replay-sums">
          <BigNumber value={at === 'start' ? 0 : frame?.days ?? 0} unit="日" className="text-[44px]" />
          {total && total.volume > 0 && <BigNumber value={at === 'start' ? 0 : Math.round((frame?.volume ?? 0) / 100) / 10} decimals={1} unit="t" className="text-[44px]" />}
        </div>
        {n > 1 && (
          <div
            ref={wave} className="replay-wave" role="slider" tabIndex={0} aria-label="週" aria-valuemin={1} aria-valuemax={n} aria-valuenow={i + 1}
            aria-valuetext={`${dayText(from)}の週、${frame?.days ?? 0}日目まで`} onPointerDown={hold} onPointerMove={e => { if (clock.current.holding && e.buttons) scrub(e); }}
            onPointerUp={release} onPointerCancel={release} onKeyDown={onKey}
          >
            <Bars week={week} />
            <span ref={played} className="replay-played"><span ref={playedIn}><Bars week={week} /></span></span>
            <i ref={head} className="replay-now"><i /></i>
          </div>
        )}
        <div className="replay-ends" data-on={ended || undefined} inert={!ended}>
          <GhostButton small icon="refresh" onClick={() => setRun(r => r + 1)}>もう一度</GhostButton>
          <GhostButton small onClick={onClose}>とじる</GhostButton>
        </div>
      </div>
    </Scene>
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

export const lastDayOf = (d: Date): Date => addDays(d, 0);
