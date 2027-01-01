// 種目の性質: 種類（大きい種目・単関節・小さい部位）・道具・重さの刻みと、目的ごとの回数の帯・休憩の長さ。純粋な関数だけ。
//
// 下の数字は、調査をもとにした目安で、研究で決まった値ではない（設計書の5章・6章）。変えるときは、ここだけを直す
import type { Muscle, Parts } from '../muscles.ts';
import { round2 } from './history.ts';
import type { Equipment, ExerciseDay, ExerciseKind, ExerciseTraits, Goal, RepRange } from './types.ts';

/** 目的 × 種類ごとの回数の帯 */
const REP_RANGES: Record<Goal, Record<ExerciseKind, RepRange>> = {
  muscle: { compound: { lo: 6, hi: 10 }, isolation: { lo: 8, hi: 12 }, small: { lo: 10, hi: 15 } },
  strength: { compound: { lo: 3, hi: 6 }, isolation: { lo: 6, hi: 10 }, small: { lo: 8, hi: 12 } },
  tone: { compound: { lo: 10, hi: 15 }, isolation: { lo: 10, hi: 15 }, small: { lo: 12, hi: 20 } },
};
/** 帯をずらすときの限度 */
const REPS_MIN = 3;
export const REPS_MAX = 20;

/** セットの間の休憩（秒） */
const REST_SEC: Record<Goal, Record<ExerciseKind, number>> = {
  muscle: { compound: 150, isolation: 90, small: 90 },
  strength: { compound: 180, isolation: 120, small: 120 },
  tone: { compound: 60, isolation: 45, small: 45 },
};

/** 重さの刻み（kg）の最初の値。ジムによって違うので、記録と設定を優先する */
const FIRST_STEP: Record<Equipment, number> = { barbell: 2.5, machine: 5, dumbbell: 2, bodyweight: 2.5 };
/** 記録の重さの違いを、刻みとみなす下限（kg）。これより小さい違いは、数え違いとみなす */
const STEP_MIN = 0.5;

const SMALL_MUSCLES: readonly Muscle[] = ['abs', 'calves', 'forearm', 'biceps', 'triceps'];
const SMALL_ISOLATION: readonly Muscle[] = ['delt_side', 'delt_rear', 'erector'];
const COMPOUND_WORDS = ['プレス', 'スクワット', 'デッドリフト', 'ロウ', '懸垂', 'プルダウン', 'ディップ', 'スラスト'];
/** 補助の部位が多くても、1つの関節だけを動かす種目 */
const SINGLE_JOINT_WORDS = ['レイズ', 'フライ', 'カール', 'エクステンション'];

/** 名前に入っている言葉と道具（上から順に見る）。どれでもなければマシン */
const EQUIPMENT_WORDS: readonly (readonly [Equipment, readonly string[]])[] = [
  ['machine', ['スミス']], // 「スミススクワット」などが、下のバーベルに当たらないように、先に見る
  ['dumbbell', ['ダンベル', 'ハンマー']],
  ['bodyweight', ['懸垂', 'ディップ', 'クランチ', 'レッグレイズ', 'アブローラー']],
  ['barbell', ['バーベル', 'ベンチプレス', 'デッドリフト', 'スクワット', 'EZ', 'オーバーヘッド', 'ベントオーバー', 'スカルクラッシャー', 'ヒップスラスト']],
];

/** 種目の種類・道具・刻みを、名前・部位・記録から決める。stepOverride（ユーザーが決めた刻み）があれば、刻みはいつもそれ */
export function exerciseTraits(name: string, parts: Parts | undefined, days: readonly ExerciseDay[], stepOverride?: number): ExerciseTraits {
  const label = name.normalize('NFKC').toUpperCase(); // 全角や小文字の「EZ」・半角のカナでも、同じ言葉とみなす
  const equipment = EQUIPMENT_WORDS.find(([, words]) => hasWord(label, words))?.[0] ?? 'machine';
  const step = stepOverride !== undefined && Number.isFinite(stepOverride) && stepOverride > 0
    ? stepOverride
    : usedStep(days, FIRST_STEP[equipment]);
  return { kind: kindOf(label, parts), equipment, step };
}

const hasWord = (label: string, words: readonly string[]): boolean => words.some(w => label.includes(w));

function kindOf(label: string, parts: Parts | undefined): ExerciseKind {
  const primary = parts?.primary ?? null;
  if (primary && SMALL_MUSCLES.includes(primary)) return 'small';
  const manyMuscles = (parts?.secondary.length ?? 0) >= 2;
  if ((manyMuscles || hasWord(label, COMPOUND_WORDS)) && !hasWord(label, SINGLE_JOINT_WORDS)) return 'compound';
  return primary && SMALL_ISOLATION.includes(primary) ? 'small' : 'isolation';
}

/** 記録にある重さの、いちばん小さい違い。最初の値より細かければ、それがその人の刻み（例: マシンで 47.5 と 50 → 2.5） */
function usedStep(days: readonly ExerciseDay[], first: number): number {
  const kgs = [...new Set(days.flatMap(d => d.sets.map(s => s.kg)))]
    .filter(kg => kg > 0) // 0 は自重。重さとの差は、刻みではない
    .sort((a, b) => a - b);
  let step = first;
  for (let i = 1; i < kgs.length; i++) {
    const diff = round2((kgs[i] as number) - (kgs[i - 1] as number));
    if (diff >= STEP_MIN && diff < step) step = diff;
  }
  return step;
}

/**
 * 目的と種類の回数の帯。いつもの回数（medianReps）が帯の外なら、幅を変えずにずらす。
 * 設定で目的を自分で選んだ人には、medianReps に null を渡す（選んだ目的の帯を、そのまま使う）
 */
export function repRange(goal: Goal, kind: ExerciseKind, medianReps: number | null): RepRange {
  const { lo, hi } = REP_RANGES[goal][kind];
  if (medianReps !== null && medianReps > hi) {
    const top = Math.min(REPS_MAX, Math.ceil(medianReps));
    return { lo: top - (hi - lo), hi: top };
  }
  if (medianReps !== null && medianReps < lo) {
    const bottom = Math.max(REPS_MIN, Math.floor(medianReps));
    return { lo: bottom, hi: bottom + (hi - lo) };
  }
  return { lo, hi };
}

/** セットの間の休憩（秒） */
export function restSecFor(goal: Goal, kind: ExerciseKind): number {
  return REST_SEC[goal][kind];
}
