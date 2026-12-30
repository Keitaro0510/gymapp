// 計算その2（回復・週のセット数・メニュー・ひとこと・ふり返り・講評）が共通で使う、小さな関数。DOM にも通信にも触れない。
// week-review.ts は、アプリの外（UTC で動く所）にも写して使う。ここの import は src/coach/・src/stats.ts・src/load.ts・src/muscles.ts・src/types.ts の範囲に収める
import { addDays, dayKey } from '../stats.ts';
import type { Workout } from '../types.ts';

/** 日時を読んだ記録 */
export interface Dated { at: Date; w: Workout }

/** end より前（start があれば、それ以降）の記録を、古い順に並べる。渡された順番に頼らないように、計算の前に通す。日時の読めない記録は入らない */
export function datedWorkouts(workouts: readonly Workout[], end: Date, start?: Date): Dated[] {
  return workouts
    .map(w => ({ at: new Date(w.date), w }))
    .filter(x => x.at < end && (!start || x.at >= start))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** 今日（端末の日付）までの記録を、古い順に。今日の少し先の時刻（時計のずれ）は入れ、明日より先の記録は入れない */
export function pastWorkouts(workouts: readonly Workout[], now: Date): Dated[] {
  return datedWorkouts(workouts, addDays(now, 1));
}

/** 中央値。値がなければ null */
export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b), mid = v.length >> 1;
  return v.length % 2 ? v[mid] as number : ((v[mid - 1] as number) + (v[mid] as number)) / 2;
}

/** 小数の誤差（0.1+0.2 など）を消す。kg の差に使う */
export const round2 = (v: number): number => Math.round(v * 100) / 100;

/** 最高の重さの更新 */
export interface Gain { name: string; from: number; to: number; gain: number; date: Date }

/**
 * [start, end) に、最高の重さが上がった種目（上がり幅の大きい順）。その前の最高と比べる。前の記録がなければ、期間の最初の日の最高から。
 * 日付は、その重さに初めて届いた記録の日時。推定は使わず、実際に上がった重さだけで比べる
 */
export function weightGains(workouts: readonly Workout[], start: Date, end: Date): Gain[] {
  const byEx = new Map<string, { base: number; baseDay: string | null; to: number; date: Date }>();
  for (const { at, w } of datedWorkouts(workouts, end)) for (const s of w.sets) {
    const g = byEx.get(s.ex);
    const day = at < start ? null : dayKey(at);
    if (!g) byEx.set(s.ex, { base: s.kg, baseDay: day, to: s.kg, date: at });
    else if (day === null || g.baseDay === day) { g.base = Math.max(g.base, s.kg); g.to = g.base; }
    else if (s.kg > g.to) { g.to = s.kg; g.date = at; }
  }
  return [...byEx].filter(([, g]) => g.to > g.base)
    .map(([name, g]) => ({ name, from: g.base, to: g.to, gain: round2(g.to - g.base), date: g.date }))
    .sort((a, b) => b.gain - a.gain || b.to - a.to || (a.name < b.name ? -1 : 1));
}

/** kg の書き方（65・62.5）。不要な 0 を付けない */
export const kgText = (kg: number): string => `${round2(kg)}kg`;

/** 合計の重さの書き方（850kg・6.3t・6t） */
export const volumeText = (kg: number): string => (kg < 1000 ? `${Math.round(kg)}kg` : `${Math.round(kg / 100) / 10}t`);
