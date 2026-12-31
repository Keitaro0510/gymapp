// 棒のグラフと、点を積んだグラフ（週に何日、のような小さな数）。
// 棒は、上のふちが丸い板を、窓の中で上下に動かす（transform だけ）。のび縮みしても丸がつぶれず、期間を替えても棒が動いてつながる
import { useRef, type CSSProperties } from 'react';
import { sliderProps, useScrub, useSeen, useWidth } from './hooks.ts';
import { topOf } from './scale.ts';
import './charts.css';

export interface BarItem {
  value: number;
  /** 横軸の字。混み合う所は空にする */
  label: string;
  /** 途中の期間（今週・今月）。ふちだけの棒にする */
  now?: boolean;
}

interface Common {
  items: readonly BarItem[];
  selected: number | null;
  onSelect(i: number | null): void;
  /** 読み上げ: グラフの名前と、棒ごとの文 */
  label: string;
  textAt(i: number): string;
}

/** なぞっている横の位置 → 何本目か */
const slotAt = (count: number, width: number) => (x: number): number => count && width ? Math.min(count - 1, Math.max(0, Math.floor(x / width * count))) : -1;

export function BarChart({ items, selected, onSelect, label, textAt, format, height = 132 }: Common & {
  /** 棒の上の字。いちばん高い棒と、最後の棒にだけ出す。なぞっているときは、その棒だけ */
  format(v: number): string;
  /** いちばん高い棒の高さ（px） */
  height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const width = useWidth(ref), seen = useSeen(ref);
  const top = topOf(items.map(b => b.value)), last = items.length - 1;
  const peak = items.findIndex(b => b.value === top);
  const scrub = useScrub(ref, { count: items.length, selected, rest: last, onSelect, indexAt: slotAt(items.length, width) });
  return (
    <div
      ref={ref} className="ch-scrub ch-bars" data-live={selected !== null || undefined} style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)`, '--h': `${height}px` } as CSSProperties}
      {...sliderProps(label, items.length, selected ?? last, items.length ? textAt(selected ?? last) : '')} {...scrub}
    >
      {items.map((b, i) => {
        const part = seen ? Math.max(b.value > 0 ? .02 : 0, b.value / top) : 0;
        const named = selected !== null ? i === selected : b.value > 0 && (i === last || (i === peak && peak < last - 1));
        return (
          <div key={i} data-on={i === selected || undefined} data-now={b.now || undefined} style={{ '--i': i } as CSSProperties} aria-hidden="true">
            <div className="ch-slot"><i style={{ transform: `translateY(${(1 - part) * 100}%)` }} /></div>
            <b data-off={!named || undefined} style={{ transform: `translate(-50%, ${-part * height}px)` }}>{format(b.value)}</b>
            <span>{b.label}</span>
          </div>
        );
      })}
    </div>
  );
}

/** 点を下から積む。goal までの届いていない分は、うすい輪で見せる */
export function PillChart({ items, selected, onSelect, label, textAt, goal, rows = 7 }: Common & {
  goal: number;
  /** 縦の数（1週間なら7） */
  rows?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const width = useWidth(ref), seen = useSeen(ref);
  const last = items.length - 1;
  const scrub = useScrub(ref, { count: items.length, selected, rest: last, onSelect, indexAt: slotAt(items.length, width) });
  return (
    <div
      ref={ref} className="ch-scrub ch-pills" data-live={selected !== null || undefined} style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}
      {...sliderProps(label, items.length, selected ?? last, items.length ? textAt(selected ?? last) : '')} {...scrub}
    >
      {items.map((b, i) => (
        <div key={i} data-on={i === selected || undefined} data-hit={b.value >= goal || undefined} data-now={b.now || undefined} aria-hidden="true">
          {Array.from({ length: rows }, (_, k) => {
            const n = rows - k; // 上から描くので、下から数えて n 個目
            return <i key={k} data-fill={(seen && n <= b.value) || undefined} data-goal={n <= goal || undefined} style={{ '--d': `${i * 18 + n * 45}ms` } as CSSProperties} />;
          })}
          <span>{b.label}</span>
        </div>
      ))}
    </div>
  );
}
