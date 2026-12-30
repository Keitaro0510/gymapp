// 種目の並べ替えの計算。DOM にも通信にも触れない。指の動きは use-reorder.ts
import type { Change, Row, Rows } from '../../data.ts';

const byPosition = (a: Row, b: Row): number => (Number(a.position) - Number(b.position)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** ids の from 番目を to 番目に動かした並び（端で止まる） */
export function moved<T>(ids: readonly T[], from: number, to: number): T[] {
  const out = [...ids];
  const picked = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, ...picked);
  return out;
}

/**
 * 種目を ids の順に並べる変更。位置を 0 からの連番に付け直し、変わった行だけを送る（今までの ↑↓ と同じ付け方。src/gym-rows.ts の moveExerciseChanges）。
 * ids にない種目（並べ替えている間に、別の端末で増えたもの）は、今の順のまま後ろに置く
 */
export function reorderChanges(rows: Rows, ids: readonly string[]): Change[] {
  const active = (rows.gym_exercises ?? []).filter(r => !r.deleted_at).sort(byPosition);
  const byId = new Map(active.map(r => [r.id, r]));
  const listed = ids.flatMap(id => byId.get(id) ?? []);
  return [...listed, ...active.filter(r => !ids.includes(r.id))]
    .flatMap((r, position): Change[] => (Number(r.position) === position ? [] : [{ table: 'gym_exercises', action: 'update', id: r.id, row: { position } }]));
}

/** 動かし始めたときの、行の場所と高さ（一覧の上から） */
export interface Slot { top: number; height: number }

/** from 番目の行を dy だけ動かしたとき、何番目に入るか。となりの行の真ん中を、動かしている行の真ん中が越えたら入れ替わる */
export function dropIndex(slots: readonly Slot[], from: number, dy: number): number {
  const middle = (s: Slot): number => s.top + s.height / 2;
  const own = slots[from];
  if (!own) return from;
  const at = middle(own) + dy;
  return slots.filter((s, i) => i !== from && (i < from ? middle(s) <= at : middle(s) < at)).length;
}
