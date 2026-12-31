// グラフの目盛りと、見せる範囲の計算。DOM にも React にも触れない純粋な関数だけ
import type { Pt } from './curve.ts';

/** 時刻（ミリ秒）と値 */
export interface TimePoint { t: number; v: number }
/** 描く場所（px） */
export interface Box { left: number; right: number; top: number; bottom: number }
/** 見せる範囲。from〜to は時刻、lo〜hi は値 */
export interface Range { from: number; to: number; lo: number; hi: number }
/** もとの座標（unitPoints）→ 画面の px。x = tx + sx×もとの x、y = ty + sy×もとの y */
export interface View { sx: number; tx: number; sy: number; ty: number }

/** もとの座標の大きさ。全部の点が 0〜1000 におさまる */
const UNIT = 1000;

const firstT = (p: readonly TimePoint[]): number => p[0]?.t ?? 0;
const lastT = (p: readonly TimePoint[]): number => p[p.length - 1]?.t ?? 0;
function extent(p: readonly TimePoint[]): { min: number; max: number } {
  const v = p.map(q => q.v);
  return { min: Math.min(...v), max: Math.max(...v) };
}

/** 点を、もとの座標に置く。線はここで1回だけ作り、見せる範囲は viewOf の transform で変える */
export function unitPoints(p: readonly TimePoint[]): Pt[] {
  const t0 = firstT(p), dt = lastT(p) - t0, { min, max } = extent(p);
  return p.map(q => ({ x: dt > 0 ? (q.t - t0) / dt * UNIT : 0, y: max > min ? (max - q.v) / (max - min) * UNIT : 0 }));
}

/** 見せる範囲を box に合わせる変換 */
export function viewOf(p: readonly TimePoint[], range: Range, box: Box): View {
  const w = box.right - box.left, h = box.bottom - box.top;
  const t0 = firstT(p), { min, max } = p.length ? extent(p) : { min: 0, max: 0 };
  const span = range.to - range.from, height = range.hi - range.lo || 1;
  return {
    sx: span > 0 ? (lastT(p) - t0) / span * w / UNIT : 0,
    tx: span > 0 ? box.left + (t0 - range.from) / span * w : box.left + w / 2, // 1日だけなら、真ん中
    sy: (max - min) / height * h / UNIT,
    ty: box.bottom - (max - range.lo) / height * h,
  };
}

/** 縦の範囲。線が上下のふちに付かないように、少し広げる。同じ値だけなら、線は真ん中 */
export function valueRange(values: readonly number[]): { lo: number; hi: number } {
  if (!values.length) return { lo: 0, hi: 1 };
  const min = Math.min(...values), max = Math.max(...values), d = max - min;
  if (!(d > 0)) { const pad = Math.max(2.5, Math.abs(max) * .08); return { lo: min - pad, hi: max + pad }; }
  return { lo: min - d * .18, hi: max + d * .1 };
}

/** 棒の高さの基準（いちばん大きい値。全部 0 でも割り算できるように、そのときは 1） */
export const topOf = (values: readonly number[]): number => Math.max(0, ...values) || 1;

/** 小さい順に並んだ xs の中で、x にいちばん近い番号。空なら -1 */
export function nearest(xs: readonly number[], x: number): number {
  let lo = 0, hi = xs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (x > ((xs[mid] as number) + (xs[mid + 1] as number)) / 2) lo = mid + 1; else hi = mid;
  }
  return hi < 0 ? -1 : lo;
}

export interface Tick { t: number; text: string }

/** 横軸の目盛り（from より後、to まで）。max 個におさまる、いちばん細かい刻みを選ぶ。日 → 週 → 月 → 年 */
export function timeTicks(from: number, to: number, max: number): Tick[] {
  const last = new Date(to);
  const y = last.getFullYear(), m = last.getMonth(), d = last.getDate();
  const collect = (dates: (i: number) => Date, text: (d: Date) => string): Tick[] | null => {
    const out: Tick[] = [];
    for (let i = 0; ; i++) {
      const date = dates(i), t = date.getTime();
      if (t <= from) return out.reverse();
      if (t > to) continue;
      out.push({ t, text: text(date) });
      if (out.length > max) return null;
    }
  };
  for (const step of [1, 2, 7, 14]) {
    const days = collect(i => new Date(y, m, d - i * step), x => `${x.getMonth() + 1}/${x.getDate()}`);
    if (days) return days;
  }
  for (const step of [1, 2, 3, 6]) {
    const months = collect(i => new Date(y, m - m % step - i * step, 1), x => x.getMonth() ? `${x.getMonth() + 1}月` : `${x.getFullYear()}年`);
    if (months) return months;
  }
  for (let step = 1; ; step *= 2) {
    const years = collect(i => new Date(y - y % step - i * step, 0, 1), x => `${x.getFullYear()}年`);
    if (years) return years;
  }
}
