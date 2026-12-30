// 架空の4か月分の記録（18種目・44回）。テストだけで使う。実際の記録ではない。
// 週に2〜3回（押す・引く・脚を順番に）。伸びている・横ばい・低下・回数だけ・自重・部位なし・文字の RPE などを、種目ごとに作り分ける
import { DEFAULT_PARTS } from '../src/muscles.ts';

/** 記録を見る日時（最後のトレーニングの翌日の昼） */
export const NOW = new Date(2026, 11, 28, 12);

const DAYS = 44;
/** i 回目のトレーニングの日（2.7日おきくらい。最後が 12/27） */
const dateOf = i => new Date(2026, 11, 27 - Math.round((DAYS - 1 - i) * 2.75), 19, (i * 7) % 60);
const step = (from, by, every) => k => from + by * Math.floor(k / every);

/** 種目ごとの、k 回目（0 から）の [重さ, 回数の列, RPE]。null の回はやらない */
const PLAN = {
  // 押す日
  ベンチプレス: { day: 0, at: k => [step(55, 2.5, 4)(k), [10, 9, 8, 8], 8] }, // 伸びている
  ダンベルショルダープレス: { day: 0, at: k => [18, [10, 10, 9], k < 11 ? 7 : 8.5] }, // 横ばい（同じ重さがきつくなっている）
  ダンベルサイドレイズ: { day: 0, at: k => [8, Array(3).fill(Math.min(15, 11 + Math.floor(k / 3)))] }, // 軽いダンベルで回数を伸ばしている
  トライセプスプレスダウン: { day: 0, at: k => [25, [15, 14, 13], '8'] }, // 13回以上が中心で横ばい。RPE は文字
  チェストディップ: { day: 0, at: k => [0, [8, 7, 6].map(n => n + Math.floor(k / 4))] }, // 自重で伸びている
  ダンベルフライ: { day: 0, at: k => k < 6 ? [14, [12, 12, 10]] : null }, // 途中でやめた（消した種目）
  // 引く日
  ラットプルダウン: { day: 1, at: k => [k < 4 ? 45 : 47.5, [10, 10, 10], 8] }, // ずっと 47.5kg
  シーテッドロウ: { day: 1, at: k => [step(40, 5, 5)(k), [12, 10, 10], 7.5] }, // マシンで伸びている
  懸垂: { day: 1, at: k => [0, [8, 7, 6]] }, // 自重で横ばい
  ダンベルカール: { day: 1, at: k => [k < 10 ? 12 : 10, [10, 10, 9], 8] }, // 下がっている
  ハンマーカール: { day: 1, at: k => [12, k < 9 ? [12, 11, 10] : [8, 7, 7]] }, // 帯の下限に届かなくなった
  カスタムロウ: { day: 1, at: k => [30, [10, 10]] }, // 部位が決まっていない種目
  // 脚の日
  バーベルスクワット: { day: 2, at: k => [step(80, 2.5, 3)(k), [8, 8, 7, 7], 8.5] }, // 伸びている
  レッグプレス: { day: 2, at: k => [k < 10 ? 120 : 160, k < 10 ? [12, 12, 12] : [6, 6, 6], 8] }, // 重くして回数を減らした
  レッグカール: { day: 2, at: k => k % 2 ? null : [30, [12, 12, 11], ''] }, // 2回に1回だけ
  カーフレイズ: { day: 2, at: k => [40, [15, 15, 15]] }, // 13回以上で横ばい
  クランチ: { day: 2, at: k => [0, Array(3).fill(Math.min(25, 15 + k))] }, // 自重で20回を超えた
  ヒップスラスト: { day: 2, at: k => k < 9 ? [60, [10, 10, 10], 8] : null }, // しばらくやっていない
};

/** 新しい順（state.workouts と同じ） */
export const workouts = Array.from({ length: DAYS }, (_, i) => ({
  date: dateOf(i).toISOString(),
  durationSec: i % 5 ? 3000 + (i % 7) * 240 : null,
  sets: Object.entries(PLAN).filter(([, p]) => p.day === i % 3).flatMap(([ex, p]) => {
    const today = p.at(Math.floor(i / 3));
    if (!today) return [];
    const [kg, reps, rpe = null] = today;
    const warmUp = kg >= 40 ? [{ ex, kg: Math.round(kg / 5) * 2.5, reps: 10, rpe: null, note: 'アップ' }] : [];
    return [...warmUp, ...reps.map(n => ({ ex, kg, reps: n, rpe, note: '' }))];
  }),
})).reverse();

export const exercises = Object.keys(PLAN);
/** 種目名 → 部位（消した種目も含む。「カスタムロウ」は部位が決まっていない） */
export const partsByName = new Map(exercises.map(ex => [ex, DEFAULT_PARTS[ex] ?? { primary: null, secondary: [] }]));
