// 種目を足す・消したのを戻す、の計算と、足すときの候補。DOM にも通信にも触れない
import { MENU_PARTS } from '../../coach/parts.ts';
import { applyChanges, type Change, type Row, type Rows } from '../../data.ts';
import { addExerciseChanges } from '../../gym-rows.ts';
import { DEFAULT_PARTS } from '../../muscles.ts';
import { reorderChanges } from './order.ts';

/** いくつかの種目を、1回の操作で足す。もうある種目は足さない。消した種目は戻す（addExerciseChanges と同じ） */
export function addManyChanges(rows: Rows, names: readonly string[], newId: () => string): Change[] {
  const all: Change[] = [];
  let now = rows;
  for (const name of new Set(names)) {
    if ((now.gym_exercises ?? []).some(r => !r.deleted_at && r.name === name)) continue;
    const changes = addExerciseChanges(now, name, newId);
    all.push(...changes);
    now = applyChanges(now, changes, '');
  }
  return all;
}

/** 消した種目を、消す前の並び（order。種目の id）の場所に戻す。もう戻っていれば、変えない */
export function restoreChanges(rows: Rows, id: string, order: readonly string[]): Change[] {
  const list = rows.gym_exercises ?? [];
  if (!list.some(r => r.id === id && r.deleted_at)) return [];
  const moves = reorderChanges({ ...rows, gym_exercises: list.map(r => (r.id === id ? { ...r, deleted_at: null } : r)) }, order);
  const own = moves.find(c => c.id === id);
  return [{ table: 'gym_exercises', action: 'update', id, row: { deleted_at: null, ...own?.row } }, ...moves.filter(c => c !== own)];
}

export interface Group { label: string; names: string[] }

/** 足す候補: 前に使っていた種目（新しく消した順）と、よくある種目（部位ごと。まだ足していないもの） */
export function candidates(rows: Rows): Group[] {
  const list = rows.gym_exercises ?? [];
  const active = new Set(list.filter(r => !r.deleted_at).map(r => String(r.name)));
  const deletedAt = (r: Row): number => new Date(String(r.deleted_at)).getTime() || 0;
  const used = [...new Set(list.filter(r => r.deleted_at && !active.has(String(r.name))).sort((a, b) => deletedAt(b) - deletedAt(a)).map(r => String(r.name)))];
  const common = Object.entries(DEFAULT_PARTS).filter(([name]) => !active.has(name) && !used.includes(name));
  return [
    { label: '前に使っていた種目', names: used },
    ...MENU_PARTS.map(p => ({ label: p.label, names: common.filter(([, parts]) => parts.primary !== null && p.muscles.includes(parts.primary)).map(([name]) => name) })),
  ].filter(g => g.names.length);
}

/** ひらがな・半角のカナ・大文字小文字のちがいをなくす */
const plain = (text: string): string => text.normalize('NFKC').trim().toLowerCase().replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));

/** 種目の名前に、打った文字が入っているか */
export const matchesText = (name: string, query: string): boolean => plain(name).includes(plain(query));
