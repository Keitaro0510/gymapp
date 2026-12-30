// 種目のメモと動画のリンクを変える変更の列。DOM にも通信にも触れない。
// 欄ごとに別々に保存するので、変えた列だけを送る（リンクが書きかけでも、メモは保存できる）。値の検査は src/exercise-detail.ts
import type { Change, Row, Rows } from '../../data.ts';
import { checkNotes, normalizeVideoUrl } from '../../exercise-detail.ts';

function rowOf(rows: Rows, id: string): Row {
  const row = rows.gym_exercises?.find(r => r.id === id);
  if (!row) throw new Error('その種目が見つかりません');
  return row;
}
const update = (id: string, row: Record<string, unknown>): Change[] => [{ table: 'gym_exercises', action: 'update', id, row }];

/** メモを変える。長すぎればエラー */
export function notesChanges(rows: Rows, id: string, text: string): Change[] {
  const notes = checkNotes(text);
  return (rowOf(rows, id).notes ?? '') === notes ? [] : update(id, { notes });
}

/** 動画のリンクを変える。空なら消す。http(s) 以外・長すぎるものはエラー */
export function videoChanges(rows: Rows, id: string, text: string): Change[] {
  const video_url = normalizeVideoUrl(text);
  return (rowOf(rows, id).video_url ?? null) === video_url ? [] : update(id, { video_url });
}
