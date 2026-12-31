// 部位ごとの週のセット数。主の部位は1、補助は0.5で数える（分析の負荷の割合と同じ重み）。DOM にも通信にも触れない純粋な関数
import { SECONDARY_WEIGHT } from '../load.ts';
import { MUSCLES, type Muscle } from '../muscles.ts';
import { addDays } from '../stats.ts';
import type { Workout } from '../types.ts';
import { datedWorkouts } from './common.ts';
import type { MuscleSets, PartsByName, VolumeBand } from './types.ts';

// 帯の境目（1週あたりのセット数）。調査をもとにした目安で、研究で決まった値ではない。調整したいときはここだけ直す
/** これより少ないと「少なめ」 */
const MAINTAIN_FROM = 4;
/** これより少ないと「維持〜ゆっくり」 */
const RANGE_FROM = 10;
/** これより多いと「多め」。ここまでが「目安の範囲」 */
const RANGE_TO = 20;

const WEEK_DAYS = 7;

export const BAND_LABEL: Record<VolumeBand, string> = { low: '少なめ', maintain: '維持〜ゆっくり', range: '目安の範囲', high: '多め' };

/** [start, end) のセット数を、部位ごとに 主1・補助0.5 で足す */
export function countSets(workouts: readonly Workout[], partsByName: PartsByName, start: Date, end: Date): Map<Muscle, number> {
  const sets = new Map<Muscle, number>();
  const add = (m: Muscle, n: number): void => { sets.set(m, (sets.get(m) ?? 0) + n); };
  for (const { w } of datedWorkouts(workouts, end, start)) for (const s of w.sets) {
    const parts = partsByName.get(s.ex);
    if (!parts?.primary) continue;
    add(parts.primary, 1);
    for (const m of parts.secondary) add(m, SECONDARY_WEIGHT);
  }
  return sets;
}

/** 週のセット数の目安がない部位。脊柱起立筋だけの、週のセット数の資料は見つからなかった（出典は src/forms/SOURCES.md）。「少なめ」と言って、重いデッドリフトを増やすようすすめない */
export const hasTarget = (m: Muscle): boolean => m !== 'erector';

export function bandOf(setsPerWeek: number): VolumeBand {
  return setsPerWeek < MAINTAIN_FROM ? 'low' : setsPerWeek < RANGE_FROM ? 'maintain' : setsPerWeek <= RANGE_TO ? 'range' : 'high';
}

/** 今日を含む直近 days 日の、1週あたりのセット数（MUSCLES の順に全部の部位）。days=28 なら4週の平均 */
export function weeklySets(workouts: readonly Workout[], partsByName: PartsByName, now: Date, days = WEEK_DAYS): MuscleSets[] {
  const span = days >= 1 ? Math.floor(days) : WEEK_DAYS;
  const total = countSets(workouts, partsByName, addDays(now, 1 - span), addDays(now, 1));
  return MUSCLES.map(({ id }) => {
    const sets = (total.get(id) ?? 0) * WEEK_DAYS / span;
    return { muscle: id, sets, band: bandOf(sets) };
  });
}
