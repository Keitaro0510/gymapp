// 体の光り方・カレンダーの水・ヒートマップの濃さにだけ使う数え方。DOM にも通信にも触れない純粋な関数。
// 自重（0kg）のセットは 重さ×回数 が 0 で、クランチだけの日は体が光らない。ここでは「その人のふだんの1セット」と同じとみなす。
// 合計の重さなどの数字には使わない（それは src/load.ts・src/stats.ts）
import { SECONDARY_WEIGHT } from '../load.ts';
import type { Muscle } from '../muscles.ts';
import type { SetEntry, Workout } from '../types.ts';
import { datedWorkouts, median, type Dated } from './common.ts';
import type { Levels, PartsByName } from './types.ts';

/** 重さのあるセットが1つもない人の「ふだんの1セット」（30kg を10回くらい）。目安で、根拠のある値ではない */
const DEFAULT_SET_VOLUME = 300;
/** セットのない記録や、回数 0 だけの記録がある日の濃さ。「記録なし」と見分けるためのごく小さい値 */
const MIN_DAY_EFFORT = 1;

/** その人のふだんの1セット: 重さのあるセットの 重さ×回数 の中央値。なければ 300 */
export function typicalSetVolume(workouts: readonly Workout[]): number {
  return median(workouts.flatMap(w => w.sets.map(s => s.kg * s.reps)).filter(v => v > 0)) ?? DEFAULT_SET_VOLUME;
}

/** 1セットの濃さ。重さがあれば 重さ×回数。自重（0kg）は、ふだんの1セットと同じ。回数 0 は 0 */
export function setEffort(set: SetEntry, typical: number): number {
  const volume = set.kg * set.reps;
  return volume > 0 ? volume : set.reps > 0 ? typical : 0;
}

/** 端末の日付の YYYY-MM-DD */
function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 日ごとの濃さ。記録のある日だけが入り、必ず 0 より大きい */
export function dayEfforts(workouts: readonly Workout[]): Map<string, number> {
  const typical = typicalSetVolume(workouts);
  const days = new Map<string, number>();
  for (const w of workouts) {
    const at = new Date(w.date);
    if (Number.isNaN(at.getTime())) continue;
    const key = isoDay(at);
    days.set(key, (days.get(key) ?? 0) + w.sets.reduce((a, s) => a + setEffort(s, typical), 0));
  }
  for (const [key, v] of days) if (!(v > 0)) days.set(key, MIN_DAY_EFFORT);
  return days;
}

/** 部位ごとの濃さの合計（主1・補助0.5）。使っていない部位は入らない */
export function muscleEfforts(dated: readonly Dated[], partsByName: PartsByName, typical: number): Map<Muscle, number> {
  const sums = new Map<Muscle, number>();
  const add = (m: Muscle, v: number): void => { if (v > 0) sums.set(m, (sums.get(m) ?? 0) + v); };
  for (const { w } of dated) for (const s of w.sets) {
    const parts = partsByName.get(s.ex);
    if (!parts?.primary) continue;
    const effort = setEffort(s, typical);
    add(parts.primary, effort);
    for (const m of parts.secondary) add(m, effort * SECONDARY_WEIGHT);
  }
  return sums;
}

/** いちばん濃い部位を1としたときの、部位ごとの濃さ */
export function normalized(sums: ReadonlyMap<Muscle, number>): Levels {
  const max = Math.max(0, ...sums.values());
  return max > 0 ? Object.fromEntries([...sums].map(([m, v]) => [m, v / max])) as Levels : {};
}

/** [start, end) に使った部位の濃さ。主1・補助0.5。いちばん濃い部位が 1 */
export function effortLevels(workouts: readonly Workout[], partsByName: PartsByName, start: Date, end: Date): Levels {
  return normalized(muscleEfforts(datedWorkouts(workouts, end, start), partsByName, typicalSetVolume(workouts)));
}
