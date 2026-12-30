// 計算その2（回復・週のセット数・メニュー・ひとこと・ふり返り・講評）が共通で使う、小さな関数。DOM にも通信にも触れない。
// week-review.ts は、アプリの外（UTC で動く所）にも写して使う。ここの import は src/coach/・src/stats.ts・src/load.ts・src/muscles.ts・src/types.ts の範囲に収める
import { addDays } from '../stats.ts';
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
