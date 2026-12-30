// ふり返りの、字の側の部品: 数え上がる数字・場面の1枚・落ちてくる水のしずく
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { Stage } from './stage.ts';

export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

const text = (v: number, decimals: number): string => v.toLocaleString('ja-JP', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** 数字の字の幅（字の大きさを1とする）。大きな数字を、画面の幅いっぱいまで大きくするのに使う */
export const numberWidth = (s: string): number => [...s].reduce((a, c) => a + (/[.,]/.test(c) ? .27 : c === '+' ? .6 : .59), 0);

/**
 * 場面の1枚。舞台が場所を決める（--d は、今の位置からの離れ）。
 * 押す所は、中の部品に pointer-events を付ける（字は、押しても体やめくる動きをじゃましない）
 */
export function Scene({ stage, index, active, label, className = '', children }: {
  stage: Stage; index: number; active: boolean; label: string; className?: string; children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => (ref.current ? stage.page(ref.current, index) : undefined), [stage, index]);
  return <section ref={ref} className={`recap-scene ${className}`} data-on={active || undefined} aria-label={label} inert={!active}>{children}</section>;
}

/** 大きな数字。active になったら、0 から数え上がる（1回だけ）。sign は頭に付ける「+」。ms が 0 なら、渡した value をそのまま出す（goal は、最後の数） */
export function Hero({ value, goal = value, decimals = 0, unit, sign = '', active, ms = 1300, max = 260, room = 108 }: {
  value: number; goal?: number; decimals?: number; unit: string; sign?: string; active: boolean; ms?: number;
  /** 字の大きさの上限（px）と、左右の余白と単位に残す幅（px） */
  max?: number; room?: number;
}) {
  const ref = useRef<HTMLElement>(null), done = useRef<number | null>(null);
  const full = sign + text(value, decimals), widest = sign + text(goal, decimals);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (done.current === value || reducedMotion() || ms === 0) { el.textContent = full; return; }
    if (!active) { el.textContent = sign + text(0, decimals); return; }
    let raf = 0;
    const start = performance.now();
    const step = (t: number): void => {
      const p = Math.min(1, (t - start) / ms), eased = 1 - (1 - p) ** 4;
      el.textContent = p < 1 ? sign + text(value * eased, decimals) : full;
      if (p < 1) raf = requestAnimationFrame(step); else done.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [active, value, decimals, sign, full, ms]);
  return (
    <p className="recap-hero" style={{ '--chars': numberWidth(widest), '--max': `${max}px`, '--room': `${room}px` } as CSSProperties}>
      <span className="sr-only">{widest}{unit}</span>
      <b ref={ref} className="num" aria-hidden="true">{full}</b><small aria-hidden="true">{unit}</small>
    </p>
  );
}

/** 数字の下に1行ずつ出る、短い事実 */
export function Notes({ lines, active }: { lines: readonly string[]; active: boolean }) {
  return <ul className="recap-notes" data-on={active || undefined}>{lines.map((l, i) => <li key={l} style={{ '--i': i } as CSSProperties}>{l}</li>)}</ul>;
}

/** 一度に落とすしずくの上限（1年分を全部落とすと、重い） */
const MOST_DROPS = 80;
/** 数え終わるまで（ミリ秒）と、1つのしずくが落ちる時間 */
const POUR_MS = 2500, FALL_MS = 520;
/** k 番目（0〜1）が落ちる時刻（0〜1）。初めは1つずつ、だんだん速く */
const when = (k: number): number => k ** .62;

/**
 * トレーニングした日の数だけ、水のしずくが落ちて、数字が増え、水がたまる。
 * weekdays は、日ごとの曜日（0 = 月曜）。カレンダーの列と同じ場所から落ちる
 */
export function Drops({ stage, index, active, weekdays, level, onCount }: {
  stage: Stage; index: number; active: boolean; weekdays: readonly number[]; level: number; onCount(n: number): void;
}) {
  const box = useRef<HTMLDivElement>(null), played = useRef(false);
  const count = useRef(onCount);
  useLayoutEffect(() => { count.current = onCount; });
  useEffect(() => {
    const n = weekdays.length, root = box.current;
    if (played.current || reducedMotion()) { count.current(n); return; }
    if (!active || !root) { stage.fill(index, .02, true); return; }
    const { w, h } = stage.view, every = Math.max(1, Math.ceil(n / MOST_DROPS)), start = performance.now();
    const moves: Animation[] = [];
    const surface = (k: number): number => h * (1 - (.02 + (level - .02) * k) * .97);
    weekdays.forEach((day, i) => {
      if (i % every) return;
      const at = when((i + 1) / n) * POUR_MS, x = 20 + (w - 40) * (day + .5) / 7 + ((i * 37) % 11 - 5), y = surface(i / n);
      const drop = document.createElement('i'), ring = document.createElement('s');
      ring.style.left = `${x}px`;
      ring.style.top = `${y}px`;
      drop.style.left = `${x}px`;
      root.append(drop, ring);
      moves.push(
        drop.animate([{ transform: 'translateY(-30px)', opacity: .2 }, { opacity: 1, offset: .25 }, { transform: `translateY(${y}px)`, opacity: 1 }], { delay: at, duration: FALL_MS, easing: 'cubic-bezier(.45,0,.9,.55)' }),
        ring.animate([{ transform: 'translate(-50%,-50%) scale(.1)', opacity: .9 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 }], { delay: at + FALL_MS, duration: 620, easing: 'cubic-bezier(.2,.7,.3,1)' }),
      );
    });
    let raf = 0, shown = -1;
    const step = (t: number): void => {
      const p = Math.min(1, Math.max(0, (t - start - FALL_MS) / POUR_MS)), got = Math.floor(n * p ** (1 / .62) + 1e-6);
      if (got !== shown) { shown = got; count.current(got); stage.fill(index, .02 + (level - .02) * got / n); }
      if (p < 1) raf = requestAnimationFrame(step); else played.current = true;
    };
    count.current(0);
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      moves.forEach(m => m.cancel());
      root.replaceChildren();
      // 途中でめくったら、数え終わったことにする（もどったときに、同じ所を何度も待たせない）
      played.current = true;
      count.current(n);
      stage.fill(index, level);
    };
  }, [stage, index, active, weekdays, level]);
  return <div ref={box} className="recap-drops" aria-hidden="true" />;
}
