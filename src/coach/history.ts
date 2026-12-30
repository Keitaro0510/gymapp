// ある種目の記録を、1日ずつにまとめる（停滞・次の重さの計算の土台）。DOM にも通信にも触れない純粋な関数だけ。
//
// 下の数字は、調査をもとにした目安で、研究で決まった値ではない（設計書の6章）。変えるときは、ここだけを直す
import { rpeValue } from '../gym-rows.ts';
import { dayKey } from '../stats.ts';
import type { SetEntry, Workout } from '../types.ts';
import type { ExerciseDay } from './types.ts';

/** 推定1RM を出す回数の上限。回数が多いほど式のずれが大きいので、これより多いセットでは出さない */
const E1RM_MAX_REPS = 12;
/** 推定1RM の式（Epley）: 重さ ×（1 + 回数 ÷ 30） */
const EPLEY = 30;
/** 最高の重さの、この割合以上を本番のセットとみなす（それより軽いものはウォームアップ。記録に印がないため） */
const WORKING_RATIO = 0.8;
/** 「いつもの回数」は、直近のこの日数で見る（短いほど、やり方を変えたことに早くついていく） */
const USUAL_REPS_DAYS = 4;

/** 小数の計算の誤差（0.1+0.2 など）とみなす幅。重さの刻み（0.25kg〜）より、ずっと小さい */
const TINY = 1e-6;

/** DB と同じ小数2桁にそろえる */
export const round2 = (n: number): number => Math.round(n * 100) / 100;

/** kg の数字。いらない 0 を付けない（65・62.5） */
export const kgText = (kg: number): string => String(round2(kg));

/** 中央値。1つもなければ null */
export function median(values: readonly number[]): number | null {
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  const hi = v[mid];
  if (hi === undefined) return null;
  return v.length % 2 ? hi : ((v[mid - 1] as number) + hi) / 2;
}

/**
 * 推定1RM（1回だけ上げられる重さの見積もり）。出せないセット（自重・13回以上）は null。
 * 停滞の判定の中だけで使い、画面には出さない（ユーザーの決定。Issue #6）
 */
export function e1rm(kg: number, reps: number): number | null {
  if (!Number.isFinite(kg) || !Number.isFinite(reps) || kg <= 0 || reps < 1 || reps > E1RM_MAX_REPS) return null;
  return reps === 1 ? kg : kg * (1 + reps / EPLEY);
}

/** 刻みに切り下げる（61.7 → 60、刻み 2.5）。計算の誤差で 1つ下の刻みに落とさない。刻みが使えない値なら、切り下げない */
export function roundTo(kg: number, step: number): number {
  if (!Number.isFinite(kg) || kg <= 0) return 0;
  if (!Number.isFinite(step) || step <= 0) return round2(kg);
  return round2(Math.floor(kg / step + TINY) * step);
}

/** 計算に使えるセットか（重さは 0 以上、回数は 1 以上） */
export const isUsable = (s: SetEntry): boolean => Number.isFinite(s.kg) && s.kg >= 0 && Number.isFinite(s.reps) && s.reps >= 1;

/** 最高の重さが topKg のときの、本番のセットの重さか（ウォームアップの軽さではないか） */
export const isWorkingKg = (kg: number, topKg: number): boolean => kg >= topKg * WORKING_RATIO - TINY;

/** ある種目の記録を、端末の日付で1日ずつにまとめる（古い順）。workouts の並びには頼らない */
export function exerciseDays(workouts: readonly Workout[], exercise: string): ExerciseDay[] {
  const sessions = workouts
    .map(w => ({ at: new Date(w.date), sets: w.sets.filter(s => s.ex === exercise && isUsable(s)) }))
    .filter(w => w.sets.length > 0 && !Number.isNaN(w.at.getTime()))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const days = new Map<string, { date: Date; sets: SetEntry[] }>();
  for (const { at, sets } of sessions) {
    const day = days.get(dayKey(at));
    if (day) day.sets.push(...sets);
    else days.set(dayKey(at), { date: new Date(at.getFullYear(), at.getMonth(), at.getDate()), sets });
  }
  return [...days.values()].map(d => summarize(d.date, d.sets));
}

function summarize(date: Date, sets: SetEntry[]): ExerciseDay {
  const topKg = Math.max(...sets.map(s => s.kg));
  const working = sets.filter(s => isWorkingKg(s.kg, topKg));
  const maxes = working.map(s => e1rm(s.kg, s.reps)).filter(v => v !== null);
  return {
    date, sets, topKg, working,
    e1rm: maxes.length ? Math.max(...maxes) : null,
    medianReps: median(working.map(s => s.reps)) ?? 0,
    medianRpe: median(working.map(s => rpeValue(s.rpe)).filter(v => v !== null)),
  };
}

/** いちばん多く使った重さ（同じ数なら重いほう） */
export function mainWeight(sets: readonly SetEntry[]): number {
  const counts = new Map<number, number>();
  for (const s of sets) counts.set(s.kg, (counts.get(s.kg) ?? 0) + 1);
  let main = 0, most = 0;
  for (const [kg, n] of counts) if (n > most || (n === most && kg > main)) { main = kg; most = n; }
  return main;
}

/** いつもの回数（直近の、本番のセットの回数の中央値）。記録がなければ null */
export function usualReps(days: readonly ExerciseDay[]): number | null {
  return median(days.slice(-USUAL_REPS_DAYS).flatMap(d => d.working.map(s => s.reps)));
}
