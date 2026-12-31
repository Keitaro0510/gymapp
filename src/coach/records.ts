// 自己ベストの更新の見分け。セットを記録した瞬間の知らせ（設計書の8章）と、停滞の判定の両方で使う。純粋な関数だけ。
// 実際に上がった重さと回数だけで決める。推定1RM の更新は知らせない（ユーザーの決定。Issue #6）
import type { SetEntry, Workout } from '../types.ts';
import { isUsable, isWorkingKg, kgText } from './history.ts';
import { exerciseTraits } from './traits.ts';
import type { NewRecord, RecordKind } from './types.ts';

/** before（同じ種目の、それより前のセット）を超えたか。最高の重さ → 同じ重さ以上での最多回数、の順に見る */
export function beats(before: readonly SetEntry[], set: SetEntry): { kind: RecordKind; value: number; previous: number } | null {
  if (!before.length) return null;
  const topKg = Math.max(...before.map(s => s.kg));
  if (set.kg > topKg) return { kind: 'weight', value: set.kg, previous: topKg };
  const mostReps = Math.max(...before.filter(s => s.kg >= set.kg).map(s => s.reps));
  return set.reps > mostReps ? { kind: 'reps', value: set.reps, previous: mostReps } : null;
}

/**
 * いま記録したセットが自己ベストの更新なら、その中身。
 * prior は保存した記録、earlier は今日の、このセットより前のセット（このセット自身は入れない）。
 * 初めての種目は、最初の日を基準にするので、その日のうちは知らせない（最高重量の推移の「更新」と同じ数え方）
 */
export function newRecord(prior: readonly Workout[], earlier: readonly SetEntry[], set: SetEntry): NewRecord | null {
  const sameExercise = (s: SetEntry): boolean => s.ex === set.ex && isUsable(s);
  const saved = prior.flatMap(w => w.sets.filter(sameExercise));
  if (!saved.length || !isUsable(set)) return null;
  const before = [...saved, ...earlier.filter(sameExercise)];
  const hit = beats(rivals(before, set), set);
  if (!hit) return null;
  const { kind, value, previous } = hit;
  const text = kind === 'weight'
    ? `最高重量 ${kgText(value)}kg（+${kgText(value - previous)}kg）`
    : `最多回数 ${set.kg > 0 ? `${kgText(set.kg)}kg` : '自重'}×${value}回（+${value - previous}回）`;
  return { kind, ex: set.ex, value, previous, text };
}

/**
 * 比べる相手のセット。回数の更新は、それまでの最高の重さの80%以上のセットだけ（アップの軽いセットでは知らせない）。
 * 自重の種目の重りは体重に足す分なので、割合では見ずに、自重どうし・同じ重りどうしで比べる
 */
function rivals(before: readonly SetEntry[], set: SetEntry): readonly SetEntry[] {
  const topKg = Math.max(...before.map(s => s.kg));
  if (set.kg > topKg) return before; // 最高の重さの更新
  if (exerciseTraits(set.ex, undefined, []).equipment === 'bodyweight') return before.filter(s => s.kg === set.kg);
  return isWorkingKg(set.kg, topKg) ? before : [];
}
