// 分析の画面の、日付と数の書き方
import type { ExerciseSeries, DayBest } from './data.ts';
import { formatNumber } from '../../react/dial-core.ts';

export const md = (d: Date): string => `${d.getMonth() + 1}/${d.getDate()}`;
const WEEKDAYS = '日月火水木金土';
export const mdw = (d: Date): string => `${md(d)}（${WEEKDAYS[d.getDay()]}）`;
/** 今年でなければ、年も付ける */
export const dateText = (d: Date, now: Date): string => d.getFullYear() === now.getFullYear() ? md(d) : `${d.getFullYear()}/${md(d)}`;

/** グラフの右の端の字。見せる期間が今日までなら「今日」 */
export const endText = (t: number, now: Date): string => new Date(t).toDateString() === now.toDateString() ? '今日' : md(new Date(t));

/** 「82.5kg × 8回」。自重だけの種目は「12回」、重さが 0 の日は「自重 × 12回」 */
export function setText(s: ExerciseSeries, d: DayBest): string {
  if (s.unit === '回') return `${formatNumber(d.reps)}回`;
  return `${d.kg > 0 ? `${formatNumber(d.kg)}kg` : '自重'} × ${formatNumber(d.reps)}回`;
}
export const gainText = (s: ExerciseSeries, d: DayBest): string => `+${formatNumber(d.gain)}${s.unit}`;

export interface Amount { value: number; unit: 'kg' | 't'; decimals: number }
/** ボリュームの見せ方。top（くらべる中でいちばん大きい値）が 1t 以上なら t。同じグラフの中で、単位が替わらないように */
export function amount(kg: number, top: number = kg): Amount {
  if (top < 1000) return { value: Math.round(kg), unit: 'kg', decimals: 0 };
  return { value: kg / 1000, unit: 't', decimals: kg && top < 100_000 ? 1 : 0 };
}
export function amountText(kg: number, top?: number): string {
  const a = amount(kg, top);
  return `${formatNumber(a.value, a.decimals)}${a.unit}`;
}

/** 大きな数字の、字の幅の目安（em）。いちばん長い値に合わせて大きさを決め、なぞっている間に大きさが変わらないようにする */
export const emOf = (texts: readonly string[]): number =>
  Math.max(.6, ...texts.map(t => [...t].reduce((n, c) => n + ('.,'.includes(c) ? .27 : .6), 0))) + .32;
