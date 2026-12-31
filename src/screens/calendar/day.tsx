// 1回分の記録の中身（種目・セット・RPE・メモ）と、記録を消す流れ。カレンダーの日の詳細と、履歴のシートが使う
import { deleteWorkoutChanges } from '../../gym-rows.ts';
import { confirmDialog, Icon, toast } from '../../react/index.ts';
import { state } from '../../state.ts';
import { commit } from '../../sync.ts';
import type { StoredWorkout } from '../../types.ts';
import { contentsText, dateText, exerciseLines, timeText } from './book.ts';

/** 確かめてから、記録を1つ消す。消したら true */
export async function askDelete(w: StoredWorkout): Promise<boolean> {
  const at = new Date(w.date);
  const ok = await confirmDialog({
    title: `${dateText(at)} ${timeText(at)}の記録を消しますか`,
    body: `${contentsText(w)}\n\n消すと、元にもどせません。`,
    ok: '消す', danger: true,
  });
  if (!ok) return false;
  // 確かめている間に、別の端末の変更で、もうなくなっていることがある
  if (!state.workouts.some(x => x.id === w.id)) return true;
  if (!commit(rows => deleteWorkoutChanges(rows, w.id))) return false;
  toast(`${dateText(at)}の記録を消しました`);
  return true;
}

/** 種目ごとのセット */
export function SetList({ workout }: { workout: StoredWorkout }) {
  return (
    <ul>
      {exerciseLines(workout.sets).map(x => (
        <li key={x.ex} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2.25">
          <span className="min-w-0 text-15 [overflow-wrap:anywhere]">{x.ex}</span>
          <span className="ml-auto text-right font-num text-17 tabular-nums">
            {x.lines.map((line, i) => <span key={i} className="block">{line}</span>)}
          </span>
          {(x.rpe || x.notes.length > 0) && (
            <span className="w-full text-13 text-mist">
              {x.rpe && <span className="block">{x.rpe}</span>}
              {x.notes.map(n => (
                <span key={n.text} className="mt-0.5 flex gap-1.5 text-ice">
                  <span className="mt-0.5"><Icon name="note" size={16} /></span>
                  <span className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere]">{n.text}<span className="text-mist">（{n.at}）</span></span>
                </span>
              ))}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** 記録を消すボタン（字だけ。ふだんは押さないので、目立たせない） */
export function DeleteButton({ workout, label, onDeleted }: { workout: StoredWorkout; label: string; onDeleted?(): void }) {
  return (
    <button type="button" className="-ml-2 inline-flex items-center gap-1.5 px-2 text-14 text-warn" onClick={() => { void askDelete(workout).then(done => { if (done) onDeleted?.(); }); }}>
      <Icon name="trash" size={18} />{label}
    </button>
  );
}
