// 架空の記録（約4か月分・45回・18種目）。画面のテストと、開発用の画面が使う。実際の記録ではない。
// いろいろな場合を入れてある:
// - 伸びている種目（ベンチプレスなど）・横ばいの種目（シーテッドロウ・ダンベルカール・ダンベルサイドレイズ）・下がっている種目（レッグプレス）
// - 自重（懸垂・クランチ。0kg）・消した種目（スカルクラッシャー。過去の記録には出る）・部位のない種目（ケトルベルスイング）
// - 文字で入っている RPE・メモのあるセット・所要時間のない古い記録
import type { Row, Rows } from '../data.ts';
import { DEFAULT_PARTS } from '../muscles.ts';

/** 画面のテストの「今」。2026年11月12日（木）19:30 */
export const FIXTURE_NOW = '2026-11-12T19:30:00+09:00';

/** 種目ごとの重さと回数。i は、その種目の何回目か（0 が一番古い）、last は最後の回 */
interface Plan { ex: string; sets(i: number, last: number): readonly (readonly [kg: number, reps: number])[] }
const up = (ex: string, from: number, step: number, every: number, reps: readonly number[]): Plan =>
  ({ ex, sets: i => reps.map(r => [from + step * Math.floor(i / every), r - (i % every === 0 && i ? 1 : 0)]) });
const flat = (ex: string, kg: number, reps: readonly number[]): Plan =>
  ({ ex, sets: i => reps.map((r, k) => [kg, r - ((i + k) % 3 === 0 ? 1 : 0)]) });

const DAYS: Readonly<Record<'chest' | 'back' | 'legs' | 'shoulders', readonly Plan[]>> = {
  chest: [up('ベンチプレス', 50, 2.5, 2, [10, 9, 8]), up('ダンベルフライ', 10, 1, 4, [12, 12, 10]), up('スミスショルダープレス', 25, 2.5, 4, [10, 10, 9]), up('トライセプスプレスダウン', 20, 2.5, 5, [12, 12, 11])],
  back: [{ ex: '懸垂', sets: i => [[0, 5 + Math.floor(i / 3)], [0, 4 + Math.floor(i / 3)], [0, 4 + Math.floor(i / 4)]] }, up('ラットプルダウン', 40, 2.5, 3, [10, 10, 9]), flat('シーテッドロウ', 45, [10, 9, 8]), flat('ダンベルカール', 10, [11, 10, 9])],
  legs: [up('バーベルスクワット', 60, 2.5, 2, [8, 8, 8]), { ex: 'レッグプレス', sets: (i, last) => [10, 10, 9].map(r => [i > last - 4 ? 100 : 110, r]) }, up('レッグカール', 30, 2.5, 4, [12, 12, 10]), flat('カーフレイズ', 40, [15, 15, 15])],
  shoulders: [up('ダンベルショルダープレス', 14, 2, 4, [10, 9, 8]), flat('ダンベルサイドレイズ', 7, [15, 13, 12]), up('フェイスプル', 15, 2.5, 5, [15, 15, 14]), { ex: 'クランチ', sets: i => [[0, 15 + i], [0, 15 + i], [0, 12 + i]] }],
};
/** 10日で1周: 1日前に背中、3日前に胸、5日前に肩と腹、8日前に脚。だから、いちばん休めているのは脚 */
const CYCLE = [[1, 'back'], [3, 'chest'], [5, 'shoulders'], [8, 'legs']] as const;
const SESSIONS = 45;

const id = (kind: number, n: number): string => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export function makeFixture(now: Date): Rows {
  const stamp = '2026-11-01T00:00:00.000000+00:00';
  const names = [...Object.values(DAYS).flat().map(p => p.ex), 'ケトルベルスイング', 'スカルクラッシャー'];
  const gym_exercises = names.map((name, i): Row => ({
    id: id(1, i), name, position: i, deleted_at: name === 'スカルクラッシャー' ? '2026-10-01T00:00:00+00:00' : null,
    primary_muscle: DEFAULT_PARTS[name]?.primary ?? null, secondary_muscles: DEFAULT_PARTS[name]?.secondary ?? [],
    notes: name === 'ベンチプレス' ? '肩甲骨を寄せて、足で床を押す。\n下ろすのは、ゆっくり2秒。' : '',
    video_url: name === 'ベンチプレス' ? 'https://example.com/bench' : null,
    created_at: stamp, updated_at: stamp,
  }));
  const exId = new Map(gym_exercises.map(r => [r.name, r.id]));
  const gym_workouts: Row[] = [], gym_sets: Row[] = [];
  for (let n = SESSIONS - 1; n >= 0; n--) { // 古い順に作る
    const k = SESSIONS - 1 - n;
    const [offset, day] = CYCLE[n % 4] ?? CYCLE[0];
    const round = Math.floor(n / 4);
    const last = Math.floor((SESSIONS - 1 - CYCLE.findIndex(c => c[1] === day)) / 4); // この部位の日の、最後の番号
    const i = last - round;
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() - round * 10 - offset, 19, 5 + (n * 7) % 40);
    const workout_id = id(2, k);
    gym_workouts.push({
      id: workout_id, performed_at: at.toISOString(), date: new Date(at.getTime() + 9 * 3600_000).toISOString().slice(0, 10), note: '', position: k,
      duration_sec: k < 12 ? null : 45 * 60 + ((n * 13) % 25) * 60, created_at: stamp, updated_at: stamp,
    });
    const plans: Plan[] = [...DAYS[day]];
    if (day === 'chest' && i < 4) plans.push(flat('スカルクラッシャー', 15, [12, 10]));
    if (day === 'legs' && i % 3 === 0) plans.push(flat('ケトルベルスイング', 16, [15, 15]));
    let position = 0;
    for (const p of plans) {
      p.sets(i, last).forEach(([kg, reps], s) => {
        const effort = 7 + s * .5 + (i % 3) * .5;
        gym_sets.push({
          id: id(3, gym_sets.length), workout_id, exercise_id: exId.get(p.ex), kg, reps: Math.max(1, reps),
          rpe: i % 2 ? null : s === 2 ? String(effort) : effort,
          note: p.ex === 'ベンチプレス' && s === 2 && i % 4 === 1 ? '最後の1回は、ゆっくり' : '',
          position: position++, created_at: stamp, updated_at: stamp,
        });
      });
    }
  }
  return { gym_exercises, gym_workouts, gym_sets };
}
