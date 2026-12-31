// 次のトレーニングの重さと回数を、前回までの記録から決める（設計書の6章のダブルプログレッション）。純粋な関数だけ。
// 回数を帯の上限まで増やしてから、重さを1刻み上げて、下限の回数に戻る。
//
// 下の数字は、調査をもとにした目安で、研究で決まった値ではない。変えるときは、ここだけを直す
import { rpeValue } from '../gym-rows.ts';
import type { Parts } from '../muscles.ts';
import { daysBetween } from '../stats.ts';
import type { Workout } from '../types.ts';
import { exerciseDays, kgText, mainWeight, round2, roundTo, usualReps } from './history.ts';
import { exerciseTraits, repRange, REPS_MAX } from './traits.ts';
import type { ExerciseDay, ExerciseKind, Goal, NextTarget, RepRange } from './types.ts';

/** これ以上空いたら、少し軽くする（日） */
const LAYOFF_DAYS = 15;
/** これ以上空いたら、もっと軽くする（日） */
const LONG_LAYOFF_DAYS = 29;
/** 今回の空きが、前の回の空きのこの倍以内なら、いつもの間隔とみなす */
const USUAL_GAP_RATIO = 1.5;
/** 軽くする割合。空いた日数でも、下限の回数に届かない日が続いたときでも同じ */
const EASE = 0.95;
const EASE_MORE = 0.9;
/** 下限の回数に、続けて何日届かなかったら軽くするか */
const MISSES_TO_EASE = 2;
const MISSES_TO_EASE_MORE = 3;
/** 重さをこの割合だけ軽くするごとに、1回多くできるとみなす */
const WEIGHT_PER_REP = 1 / 30;
/** 1回に上げるのは、ここまで。刻みがこれより大きい軽い種目は、回数を EXTRA_REPS 回多くできてから上げる */
const MAX_RAISE = 0.1;
/** 空いたあと、この回数までは、空く前の重さに戻そうとする（それより続けていたら、今の重さをふだんの重さとみなす） */
const COMEBACK_SESSIONS = 3;
const EXTRA_REPS = 2;
/** 最後のセットの RPE がこれ以上なら、上限に届いていても、もう一度同じ重さ */
const ALL_OUT_RPE = 9.5;
const MIN_SETS = 2;
const MAX_SETS = 5;

/**
 * 次の重さと回数。記録がなければ null。
 * goalChosen は、設定で目的を自分で選んだか（`Settings.goalChosen`）。選んだ人の回数の帯は、いつもの回数に合わせてずらさない
 */
export function nextTarget(
  workouts: readonly Workout[], exercise: string, parts: Parts | undefined, goal: Goal, now: Date, stepOverride?: number, goalChosen = false,
): NextTarget | null {
  const days = exerciseDays(workouts, exercise);
  const last = days[days.length - 1];
  if (!last) return null;
  const { kind, equipment, step } = exerciseTraits(exercise, parts, days, stepOverride);
  const usual = goalChosen ? null : usualReps(days);
  // 自重の種目の重りは、体重に足す分。重りだけを見て「刻みが大きい」とは言わない
  const bandAt = (kg: number): Band => bandFor(goal, kind, usual, equipment !== 'bodyweight' && isCoarse(kg, step));
  const { kg, reps } = mainSets(last);
  const least = Math.min(...reps);
  const band = bandAt(kg);

  const target = (toKg: number, toReps: number, reason: string): NextTarget => ({
    kg: toKg, reps: toReps, repsHi: toKg > 0 ? bandAt(toKg).top : REPS_MAX,
    sets: clamp(last.working.length, MIN_SETS, MAX_SETS),
    change: toKg > kg ? 'up' : toKg < kg ? 'down' : 'same',
    reason,
  });
  const all = reps.length > 1 ? '全部' : '', each = reps.length > 1 ? 'ずつ' : '';
  const oneMore = `前回 ${reps.join('・')}回。${reps.every(n => n === least) ? `あと1回${each}` : '少ないセットをあと1回'}`;

  // 間が空いたら、その1回だけ軽く。前の回も同じくらい空いていて、それでも全部できていたなら、ふつうに進む（3週に1回の種目が、下がり続けないように）
  const gap = daysBetween(last.date, now);
  const before = days[days.length - 2];
  const lastGap = before ? daysBetween(before.date, last.date) : 0;
  const usualGap = lastGap >= LAYOFF_DAYS && gap <= lastGap * USUAL_GAP_RATIO && least >= band.lo;
  const layoff = gap >= LAYOFF_DAYS && !usualGap;

  if (kg === 0) { // 自重
    const again = Math.min(REPS_MAX, least);
    if (layoff) return target(0, again, `${gap}日ぶりなので、前と同じ${again}回から`);
    if (least >= REPS_MAX) return target(0, REPS_MAX, `前回 ${all}${least}回できたので、重りを足すのも手`);
    return target(0, least + 1, oneMore);
  }
  if (layoff) {
    const lighter = ease(kg, gap >= LONG_LAYOFF_DAYS ? EASE_MORE : EASE, step);
    if (lighter === null) { // これより軽い重さがない
      const fewer = Math.min(least, band.lo);
      return target(kg, fewer, `${gap}日ぶりなので、${fewer}回から`);
    }
    const { lo, hi } = bandAt(lighter);
    return target(lighter, clamp(least, lo, hi), `${gap}日ぶりなので、少し軽く`);
  }
  if (least < band.lo) {
    const misses = missesInARow(days, kg, band.lo);
    if (misses < MISSES_TO_EASE) return target(kg, band.lo, `前回 ${reps.join('・')}回。まず${band.lo}回${each}`);
    const lighter = ease(kg, misses >= MISSES_TO_EASE_MORE ? EASE_MORE : EASE, step);
    if (lighter === null) return target(kg, least + 1, oneMore); // これより軽い重さがない
    // 刻みの大きい種目は一気に軽くなるので、その分だけ回数を増やす（10kg を9回できる人に「8kg を10回」と言わない）
    const { lo, hi } = bandAt(lighter);
    return target(lighter, clamp(least + Math.floor((1 - lighter / kg) / WEIGHT_PER_REP + 1e-9), lo, hi),
      `${misses}回続けて${band.lo}回に届かなかったので −${kgText(kg - lighter)}kg`);
  }
  const back = gap < LAYOFF_DAYS ? beforeLayoff(days, kg) : null;
  if (back) { // 空いて軽くしたのは、その1回だけ。できたので、空く前の重さに戻す（1回に上げるのは10%まで）
    const toKg = Math.min(back.kg, Math.max(round2(kg + step), roundTo(kg * (1 + MAX_RAISE), step)));
    const { lo, hi } = bandAt(toKg);
    return target(toKg, clamp(back.reps, lo, hi), `${back.gap}日空く前の ${kgText(back.kg)}kg に${toKg < back.kg ? '近づける' : '戻す'}`);
  }
  const lastRpe = rpeValue(last.working.filter(s => s.kg === kg).pop()?.rpe);
  if (least >= band.hi && lastRpe !== null && lastRpe >= ALL_OUT_RPE) {
    return target(kg, Math.min(least, band.top), `前回は最後がぎりぎり（きつさ ${lastRpe}）だったので、もう一度`);
  }
  if (least >= band.top) {
    const heavier = round2(kg + step);
    return target(heavier, bandAt(heavier).lo, `前回 ${kgText(kg)}kg を${all}${least}回できたので +${kgText(step)}kg`);
  }
  if (least >= band.hi) return target(kg, least + 1, `刻みが大きいので、全部${band.top}回まで回数を増やす`);
  return target(kg, least + 1, oneMore);
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** 刻み1つが、1回に上げてよい幅を超えるか（軽いダンベルなど） */
const isCoarse = (kg: number, step: number): boolean => kg > 0 && step > kg * MAX_RAISE + 1e-9;

/** 回数の帯。top は「全セットここまでできたら、次は重くする」回数（ふつうは上限の hi と同じ） */
type Band = RepRange & { top: number };

function bandFor(goal: Goal, kind: ExerciseKind, usual: number | null, coarse: boolean): Band {
  if (!coarse) {
    const range = repRange(goal, kind, usual);
    return { ...range, top: range.hi };
  }
  // 刻みが大きい種目は、上限より2回多くできるまで増やす。その増やした分で帯までずらすと、いつまでも重くならないので、ずらさない
  const table = repRange(goal, kind, null);
  const { lo, hi } = repRange(goal, kind, usual !== null && usual <= table.hi + EXTRA_REPS ? Math.min(usual, table.hi) : usual);
  // 一度に大きく重くなるので、上げた直後は、目的の帯の下限から始める
  return { lo: Math.min(lo, table.lo), hi, top: Math.min(REPS_MAX, hi + EXTRA_REPS) };
}

/** その日の基準の重さ（いちばん多く使った重さ。同じ数なら重いほう）と、その重さでの回数 */
function mainSets(day: ExerciseDay): { kg: number; reps: number[] } {
  const kg = mainWeight(day.working);
  return { kg, reps: day.working.filter(s => s.kg === kg).map(s => s.reps) };
}

/** 最近の空きのあと、まだ空く前の重さに戻っていないなら、空く前の重さと回数（いちばん少なかったセット）。戻っている・空きがないなら null */
function beforeLayoff(days: readonly ExerciseDay[], kg: number): { kg: number; reps: number; gap: number } | null {
  for (let i = days.length - 1; i > 0 && i >= days.length - COMEBACK_SESSIONS; i--) {
    const old = days[i - 1] as ExerciseDay, gap = daysBetween(old.date, (days[i] as ExerciseDay).date);
    if (gap < LAYOFF_DAYS) continue;
    const main = mainSets(old);
    const returned = days.slice(i).some(d => mainSets(d).kg >= main.kg);
    return main.kg > kg && !returned ? { kg: main.kg, reps: Math.min(...main.reps), gap } : null;
  }
  return null;
}

/** 直近の日から続けて何日、その重さで下限の回数に届いていないか */
function missesInARow(days: readonly ExerciseDay[], kg: number, lo: number): number {
  let n = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    const main = mainSets(days[i] as ExerciseDay);
    if (main.kg !== kg || Math.min(...main.reps) >= lo) break;
    n++;
  }
  return n;
}

/** 刻みに切り下げて軽くする。必ず1刻み以上。0kg 以下になるなら null（自重に変えない） */
function ease(kg: number, ratio: number, step: number): number | null {
  const lighter = round2(Math.min(roundTo(kg * ratio, step), kg - step));
  return lighter > 0 ? lighter : null;
}
