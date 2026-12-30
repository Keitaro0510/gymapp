// 種目のページに出す、最近の記録と最高の数字。DOM にも通信にも触れない
import { exerciseDays, kgText } from '../../coach/history.ts';
import type { SetEntry, Workout } from '../../types.ts';

const WEEKDAY = ['日', '月', '火', '水', '木', '金', '土'];

/** 12/28（月）。now と年がちがえば、年も出す */
export function dateText(d: Date, now?: Date): string {
  const year = now && now.getFullYear() !== d.getFullYear() ? `${d.getFullYear()}/` : '';
  return `${year}${d.getMonth() + 1}/${d.getDate()}（${WEEKDAY[d.getDay()]}）`;
}

/** 0kg は自重 */
export const weightText = (kg: number): string => (kg > 0 ? `${kgText(kg)}kg` : '自重');

/** 1日分のセット（例: 40kg × 10、62.5kg × 8・8）。重さが変わるところで分ける */
export function setRuns(sets: readonly SetEntry[]): { weight: string; reps: string }[] {
  const runs: { kg: number; reps: number[] }[] = [];
  for (const s of sets) {
    const last = runs.at(-1);
    if (last?.kg === s.kg) last.reps.push(s.reps);
    else runs.push({ kg: s.kg, reps: [s.reps] });
  }
  return runs.map(r => ({ weight: weightText(r.kg), reps: r.reps.join('・') }));
}
export const runsText = (sets: readonly SetEntry[]): string => setRuns(sets).map(r => `${r.weight} × ${r.reps}`).join('、');

/** kg が 0 なら、自重だけの種目（reps が最多回数） */
export interface Best { kg: number; reps: number; date: Date }

/** 最高の重さと、その重さでいちばん多くできた回数（最初に届いた日）。記録がなければ null */
export function bestOf(workouts: readonly Workout[], exercise: string): Best | null {
  let best: Best | null = null;
  for (const { date, sets } of exerciseDays(workouts, exercise)) {
    for (const { kg, reps } of sets) if (!best || kg > best.kg || (kg === best.kg && reps > best.reps)) best = { kg, reps, date };
  }
  return best;
}
