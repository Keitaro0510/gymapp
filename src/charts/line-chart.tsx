// なめらかな線のグラフ。点は時刻のとおりに並び、線は全部の点を通って、行き過ぎない（curve.ts）。
// - 線は、もとの座標で1回だけ作る。見せる期間を替えるときは transform だけを変えるので、線が形を保ったまま、のびたり寄ったりする
//   （線の太さと丸は vector-effect で、のびても変わらない。目盛りと丸も、同じ速さで動かすので、線からずれない）
// - なぞると、指の下の点が丸で示される。値を大きく出すのは、置いた画面の側（onSelect）
import { useMemo, useRef } from 'react';
import { areaPath, dotsPath, linePath } from './curve.ts';
import { sliderProps, useScrub, useSeen, useWidth } from './hooks.ts';
import { nearest, timeTicks, topOf, unitPoints, valueRange, viewOf, type Box } from './scale.ts';
import './charts.css';

export interface LinePoint {
  /** 時刻（ミリ秒） */
  t: number;
  v: number;
  /** 小さな丸を付ける（更新した日など） */
  mark?: boolean;
}
/** 見せる期間（時刻） */
export interface Span { from: number; to: number }

const SIDE = 24, TOP = 16, FOOT = 34;
/** 右の端の字と、目盛りの字がぶつからない間 */
const TICK_GAP = 50;

export function LineChart({ points, spans, span, rest, selected, onSelect, label, textAt, endText, startText, shade, height = 212, tone = 'light' }: {
  /** 古い順 */
  points: readonly LinePoint[];
  /** 切り替えて見せる期間。全部渡しておくと、替えるときに目盛りも一緒に動く */
  spans: readonly Span[];
  /** いま見せている期間（spans の番号） */
  span: number;
  /** なぞっていないときに、丸を置く点の番号 */
  rest: number;
  selected: number | null;
  onSelect(i: number | null): void;
  /** 読み上げ: グラフの名前と、点ごとの文 */
  label: string;
  textAt(i: number): string;
  /** 右の端の字（今日など） */
  endText: string;
  /** 左の端の点に添える字。null なら出さない */
  startText?: ((i: number) => string) | undefined;
  /** うすく照らす期間（判定に使った回など）と、その説明 */
  shade?: Span & { text: string } | null | undefined;
  height?: number;
  /** sea は、深い水のような面（積み上げのグラフ） */
  tone?: 'light' | 'sea';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const width = useWidth(ref);
  const seen = useSeen(ref);
  const units = useMemo(() => unitPoints(points), [points]);

  // 期間ごとの、変換と目盛り。どれも先に作っておき、切り替えは番号を替えるだけにする
  const views = useMemo(() => {
    const box: Box = { left: SIDE, right: Math.max(SIDE + 1, width - SIDE), top: TOP, bottom: height - FOOT };
    return spans.map(s => {
      const inside = points.filter(p => p.t >= s.from && p.t <= s.to).map(p => p.v);
      const values = inside.length ? inside : points.map(p => p.v);
      // 積み上げは 0 から。推移は、変わり方が見えるように、値のある所だけを広げる
      const range = tone === 'sea' ? { lo: 0, hi: topOf(values) * 1.06 } : valueRange(values);
      return { ...s, view: viewOf(points, { ...s, ...range }, box), ticks: timeTicks(s.from, s.to, Math.max(2, Math.floor((width - 2 * SIDE) / 72))) };
    });
  }, [points, spans, width, height, tone]);
  const cur = views[span] ?? views[0];
  const paths = useMemo(() => {
    // 面の底は、どの期間でも下のふちより下になる高さに
    const base = Math.max(...views.map(v => v.view.sy > 0 ? (height + 40 - v.view.ty) / v.view.sy : 0), 1000);
    return { line: linePath(units), area: areaPath(units, base), marks: dotsPath(units.filter((_, i) => points[i]?.mark)), base };
  }, [units, points, views, height]);

  const xs = useMemo(() => cur ? units.map(u => cur.view.tx + cur.view.sx * u.x) : [], [units, cur]);
  const first = cur ? points.findIndex(p => p.t >= cur.from) : -1;
  const at = selected ?? rest;
  const scrub = useScrub(ref, {
    count: points.length, min: Math.max(0, first), selected, rest, onSelect,
    indexAt: x => first < 0 ? -1 : first + nearest(xs.slice(first), x),
  });
  if (!cur) return null;

  const { view } = cur;
  const transform = `translate(${px(view.tx)}, ${px(view.ty)}) scale(${view.sx || 1}, ${view.sy || 1})`;
  const dot = units[at] && { x: view.tx + view.sx * (units[at]?.x ?? 0), y: view.ty + view.sy * (units[at]?.y ?? 0) };
  const ticks = [...new Map(views.flatMap(v => v.ticks).map(t => [t.t, t])).values()];
  const on = new Set(cur.ticks.map(t => t.t));
  const xOf = (t: number): number => cur.to > cur.from ? SIDE + (t - cur.from) / (cur.to - cur.from) * (width - 2 * SIDE) : -99;
  const dt = (points[points.length - 1]?.t ?? 0) - (points[0]?.t ?? 0);
  const ux = (t: number): number => dt > 0 ? (t - (points[0]?.t ?? 0)) / dt * 1000 : 0;
  const start = first >= 0 && first !== at ? units[first] : undefined;
  // 字は、線の進む向きと反対側に置く
  const goesUp = (points[first + 1]?.v ?? 0) > (points[first]?.v ?? 0);

  return (
    <div
      ref={ref} className="ch-scrub ch-line" data-tone={tone} data-dense={points.filter(p => p.mark).length > 24 || undefined} data-live={selected !== null || undefined} data-seen={seen || undefined} style={{ height }}
      {...sliderProps(label, points.length, at, points[at] ? textAt(at) : '')} {...scrub}
    >
      {width > 0 && <>
        <div className="ch-wipe"><div>
          <svg className="ch-area" width={width} height={height} aria-hidden="true">
            <g className="ch-view" style={{ transform }}>
              {shade && dt > 0 && <rect className="ch-shade" x={ux(shade.from)} width={Math.max(0, ux(shade.to) - ux(shade.from))} y={-paths.base} height={paths.base * 2} />}
              <path d={paths.area} />
            </g>
          </svg>
          <svg width={width} height={height} aria-hidden="true">
            <g className="ch-view" style={{ transform }}>
              <path className="ch-glow" d={paths.line} /><path className="ch-stroke" d={paths.line} />
              <path className="ch-ring" d={paths.marks} /><path className="ch-mark" d={paths.marks} />
            </g>
          </svg>
        </div></div>
        <div className="ch-ticks" data-solo={cur.to <= cur.from || undefined} aria-hidden="true">
          {ticks.map(t => { const x = xOf(t.t); return <span key={t.t} data-off={!on.has(t.t) || x > width - SIDE - TICK_GAP || undefined} style={{ transform: `translateX(${px(x)})` }}><i>{t.text}</i></span>; })}
          <b>{endText}</b>
        </div>
        {start && startText && (
          <span key={`${first}`} className="ch-start" aria-hidden="true" style={{ transform: `translate(${px(Math.max(SIDE - 4, view.tx + view.sx * start.x))}, ${px(view.ty + view.sy * start.y + (goesUp ? 8 : -30))})` }}>{startText(first)}</span>
        )}
        {shade && <span className="ch-shade-text" aria-hidden="true" data-off={selected !== null || undefined} style={{ transform: `translateX(${px(Math.min(width - SIDE - 90, Math.max(SIDE, xOf(shade.from)) + 8))})` }}>{shade.text}</span>}
        {dot && <i className="ch-cross" aria-hidden="true" style={{ transform: `translateX(${px(dot.x)})` }} />}
        {dot && <i className="ch-dot" aria-hidden="true" style={{ transform: `translate(${px(dot.x)}, ${px(dot.y)})` }}><i /></i>}
      </>}
    </div>
  );
}

const px = (v: number): string => `${Math.round(v * 100) / 100}px`;

/** 一覧に添える、小さな線。値の並びだけを見せる（目盛りなし） */
export function Sparkline({ values, width = 76, height = 30, className = '' }: { values: readonly number[]; width?: number; height?: number; className?: string }) {
  const { line, end } = useMemo(() => {
    const min = Math.min(...values), max = Math.max(...values), pad = 5;
    const at = values.map((v, i) => ({
      x: values.length > 1 ? pad + i / (values.length - 1) * (width - pad * 2) : width / 2,
      y: max > min ? pad + (max - v) / (max - min) * (height - pad * 2) : height / 2,
    }));
    return { line: linePath(at), end: at[at.length - 1] };
  }, [values, width, height]);
  if (!end) return null;
  return (
    <svg className={`ch-spark ${className}`} width={width} height={height} aria-hidden="true">
      <path d={line} /><circle cx={end.x} cy={end.y} r="3" />
    </svg>
  );
}
