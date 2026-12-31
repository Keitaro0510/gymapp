// 種目を一覧から消す（確かめてから）。すぐあとなら、知らせの「元にもどす」で、元の場所に戻せる
import { exerciseDays } from '../../coach/history.ts';
import { deleteExerciseChanges, type ExerciseInfo } from '../../gym-rows.ts';
import { confirmDialog, toast } from '../../react/index.ts';
import { state } from '../../state.ts';
import { commit } from '../../sync.ts';
import { restoreChanges } from './add.ts';

/** onRemoved は、消した直後に呼ぶ（描き直しの前。種目のページは、ここで閉じる） */
export async function askRemove({ id, name }: ExerciseInfo, onRemoved?: () => void): Promise<void> {
  const days = exerciseDays(state.workouts, name).length;
  const ok = await confirmDialog({
    title: `「${name}」を消しますか`,
    body: days ? `種目の一覧から消えます。これまでの記録（${days}日分）は残ります。` : '種目の一覧から消えます。この種目の記録は、まだありません。',
    ok: '一覧から消す', danger: true,
  });
  if (!ok) return;
  const order = state.exerciseInfos.map(e => e.id);
  if (!commit(rows => deleteExerciseChanges(rows, name, new Date().toISOString()))) return;
  onRemoved?.();
  toast(`「${name}」を消しました`, { label: '元にもどす', onClick: () => { commit(rows => restoreChanges(rows, id, order)); } });
}
