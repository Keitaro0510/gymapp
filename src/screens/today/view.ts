// 今日の画面に出すものを決める計算（体の光り方・引き出し線・一覧・週の丸・講評の週）。DOM にも通信にも触れない純粋な関数
import type { Side } from '../../avatar/avatar.ts';
import { dayKey } from '../../clock.ts';
import { dayEfforts, effortLevels } from '../../coach/effort.ts';
import { exerciseDays } from '../../coach/history.ts';
import { partOf } from '../../coach/parts.ts';
import type { ExerciseDay, Levels, MenuPart, MuscleRecovery, PartsByName } from '../../coach/types.ts';
import type { ReviewReading } from '../../coach/week-review.ts';
import { countSets } from '../../coach/weekly-sets.ts';
import { intensity, muscleLoadRange } from '../../load.ts';
import { MUSCLE_LABEL, type Muscle } from '../../muscles.ts';
import { addDays, daysBetween, percentile90, periodStart } from '../../stats.ts';
import type { Workout } from '../../types.ts';

// ---------- 体 ----------

export type BodyRange = 'day' | 'week' | 'recovery';

/** 体の横に出す名前。一覧や設定の名前（MUSCLE_LABEL）が長いものだけ、短くする */
const SHORT: Partial<Record<Muscle, string>> = { delt_front: '肩の前', delt_side: '肩の横', delt_rear: '肩の後ろ', upper_back: '僧帽・菱形' };
const shortName = (m: Muscle): string => SHORT[m] ?? MUSCLE_LABEL[m];

/** 後ろから見たほうが、よく見える部位 */
const BACK: readonly Muscle[] = ['delt_rear', 'lats', 'upper_back', 'erector', 'triceps', 'glutes', 'hamstrings', 'calves'];

/** 引き出し線の先に出すもの（大事な順）。AvatarView が、いまの向きから見えるものを3つまで選ぶ */
export interface Label { muscle: Muscle; title: string; value: string; unit: string }

/** いちばん大事な部位が、よく見える向き */
export const facing = (labels: readonly Label[]): Side => (labels[0] && BACK.includes(labels[0].muscle) ? 'back' : 'front');

export interface LoadRow {
  muscle: Muscle;
  /** 体の光り方。自重の種目も入る。いちばん濃い部位が 1 */
  level: number;
  /** 重さ×回数の割合。いちばん多い部位が 100。重さのない種目（自重）だけの部位は null */
  percent: number | null;
  /** セット数（主1・補助0.5） */
  sets: number;
}
export interface BodyLoad {
  levels: Levels;
  /** 使った部位（割合の大きい順。自重だけの部位は最後） */
  rows: LoadRow[];
  hasWorkout: boolean;
  /** 部位が未設定で、数えられなかった種目 */
  unset: string[];
}

export function bodyLoad(workouts: readonly Workout[], partsByName: PartsByName, range: 'day' | 'week', now: Date): BodyLoad {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = range === 'week' ? periodStart('week', now) : today, end = addDays(today, 1);
  const levels = effortLevels(workouts, partsByName, start, end);
  const load = muscleLoadRange([...workouts], partsByName, start, end), sets = countSets(workouts, partsByName, start, end);
  const rows = (Object.entries(levels) as [Muscle, number][]).map(([muscle, level]): LoadRow => {
    const share = intensity(load, muscle);
    return { muscle, level, percent: share > 0 ? Math.max(1, Math.round(share * 100)) : null, sets: sets.get(muscle) ?? 0 };
  }).sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0) || b.level - a.level);
  return { levels, rows, hasWorkout: load.hasWorkout, unset: load.unset };
}

/** セット数の表示。補助は 0.5 で数えるので、小数が出ることがある */
export const setsText = (n: number): string => String(Math.round(n * 10) / 10);

/** 体の光が濃い順 */
export function loadLabels(load: BodyLoad): Label[] {
  return [...load.rows].sort((a, b) => b.level - a.level).map(r => ({
    muscle: r.muscle, title: shortName(r.muscle), value: r.percent === null ? setsText(r.sets) : String(r.percent), unit: r.percent === null ? 'セット' : '%',
  }));
}

export interface RecoveryRow extends MuscleRecovery {
  /** 最後に使った日からの日数。記録がなければ null */
  days: number | null;
}

/** 全部の部位。回復中（残りの長い順）→ 目安の時間を過ぎた部位（あいた日数の長い順）→ 記録のない部位 */
export function recoveryRows(recovery: readonly MuscleRecovery[], now: Date): RecoveryRow[] {
  return recovery.map(r => ({ ...r, days: r.lastAt ? daysBetween(r.lastAt, now) : null }))
    .sort((a, b) => b.hoursLeft - a.hoursLeft || (b.days ?? -1) - (a.days ?? -1));
}

export function recoveryLabels(rows: readonly RecoveryRow[]): Label[] {
  return rows.flatMap((r): Label[] => (r.days === null ? [] : [r.hoursLeft > 0
    ? { muscle: r.muscle, title: `${shortName(r.muscle)} あと`, value: String(r.hoursLeft), unit: '時間' }
    : { muscle: r.muscle, title: shortName(r.muscle), value: String(r.days), unit: '日前' }]));
}

/** アプリを開いたときの範囲。覚えている範囲（なければ今日）に光る部位がなければ、今週 → 回復 の順に、何か灯る範囲にする */
export function firstRange(saved: 'day' | 'week' | null, has: { day: boolean; week: boolean; /** 1回でも記録がある */ any: boolean }): BodyRange {
  if (saved !== 'week' && has.day) return 'day';
  if (has.week) return 'week';
  return has.any ? 'recovery' : saved ?? 'day';
}

// ---------- 部位のシート ----------

export interface MuscleExercise { id: string; name: string; /** 主の部位か（false は補助） */ main: boolean; /** いちばん新しい日の記録 */ last: ExerciseDay | null }

/** その部位を使う種目。主の種目が先。その中では、最近やったものから */
export function muscleExercises(workouts: readonly Workout[], exercises: readonly { id: string; name: string }[], partsByName: PartsByName, muscle: Muscle): MuscleExercise[] {
  return exercises.flatMap(({ id, name }): MuscleExercise[] => {
    const parts = partsByName.get(name), main = parts?.primary === muscle;
    return main || (parts?.primary && parts.secondary.includes(muscle)) ? [{ id, name, main, last: exerciseDays(workouts, name).at(-1) ?? null }] : [];
  }).sort((a, b) => Number(b.main) - Number(a.main) || (b.last?.date.getTime() ?? 0) - (a.last?.date.getTime() ?? 0));
}

/**
 * シートの「〇〇でメニューを組む」の部位と、必ず入れる種目。脊柱起立筋は、標準の種目では補助でしか使わず、ふつうに組むと1つも入らない。
 * 使う種目の部位で組み（デッドリフトなら脚）、その種目を入れる。使う種目がなければ null
 */
export function sheetMenu(muscle: Muscle, list: readonly MuscleExercise[], partsByName: PartsByName): { part: MenuPart; with?: string } | null {
  if (muscle !== 'erector') return { part: partOf(muscle) };
  const [top] = list, primary = top && partsByName.get(top.name)?.primary;
  return primary ? { part: partOf(primary), with: top.name } : null;
}

// ---------- 今週 ----------

export interface DayDot { key: string; label: string; done: boolean; /** 水の高さ 0〜1 */ level: number; today: boolean; future: boolean }

/** やった日の水は、少なくても見える高さから */
const LEVEL_MIN = .3;

/** 今週の7日（月曜から）。水の高さは、その人の多い日（上位10%）を 1 とした、その日の量 */
export function weekDots(workouts: readonly Workout[], now: Date): DayDot[] {
  const efforts = dayEfforts(workouts), ref = percentile90([...efforts.values()]), start = periodStart('week', now), today = dayKey(now);
  return [...'月火水木金土日'].map((label, i) => {
    const key = dayKey(addDays(start, i)), effort = efforts.get(key) ?? 0;
    return { key, label, done: effort > 0, level: effort > 0 ? LEVEL_MIN + (1 - LEVEL_MIN) * Math.min(1, effort / ref) : 0, today: key === today, future: key > today };
  });
}

/** 週の目標の一行。left は、今日から日曜までで、まだやっていない日の数。もう届かないときは、あと何日とは言わない */
export function goalLine({ days, goal, left }: { days: number; goal: number; left: number }): string {
  if (days > goal) return `目標の${goal}日より、${days - goal}日多めです`;
  if (days === goal) return `目標の${goal}日に届いています`;
  return days > 0 && goal - days <= left ? `あと${goal - days}日で、目標の${goal}日です` : `目標は週${goal}日です`;
}

// ---------- 講評・ふり返り ----------

/** 日曜のこの時刻から、その週の講評を出す（Claude が書くのも、このころ） */
const REVIEW_HOUR = 21;

/** どの週の講評を出すか */
export function reviewWeek(now: Date): { start: Date; reading: ReviewReading } {
  const week = periodStart('week', now);
  return now.getDay() === 0 && now.getHours() >= REVIEW_HOUR ? { start: week, reading: 'now' } : { start: addDays(week, -7), reading: 'later' };
}

/** 端末の計算の文（localReview）の最後の1文は、次の週の始め方。もう今週の記録があるときは、古いすすめになるので外す */
export function trimNextWeek(text: string): string {
  const at = text.lastIndexOf('。', text.length - 2);
  return at > 0 ? text.slice(0, at + 1) : text;
}

/** 年末（12月26日から）と年始（1月7日まで）に開ける、その年のふり返り。その年の記録がなければ null */
export function yearToRecap(workouts: readonly Workout[], now: Date): { year: number; start: string } | null {
  const month = now.getMonth(), date = now.getDate();
  const year = month === 11 && date >= 26 ? now.getFullYear() : month === 0 && date <= 7 ? now.getFullYear() - 1 : null;
  if (year === null || !workouts.some(w => w.sets.length && new Date(w.date).getFullYear() === year)) return null;
  return { year, start: `${year}-01-01` };
}

// ---------- 計算を覚える ----------

const same = (a: unknown, b: unknown): boolean => Object.is(a, b) || (a instanceof Date && b instanceof Date && a.getTime() === b.getTime());

/** 引数が同じなら、前の結果を返す（直近の size 回分）。画面は、タブを離れると片付くので、重い計算の結果を画面の外に持つ */
export function remember<A extends readonly unknown[], R>(f: (...args: A) => R, size = 2): (...args: A) => R {
  let known: { args: A; result: R }[] = [];
  return (...args) => {
    const hit = known.find(k => k.args.every((a, i) => same(a, args[i])));
    if (hit) return hit.result;
    const result = f(...args);
    known = [{ args, result }, ...known].slice(0, size);
    return result;
  };
}

// ---------- 言葉 ----------

/** 大きな見出しを、折れてよい所で分ける（「今日は」「背中がおすすめ」） */
export const phrases = (text: string): string[] => text.match(/[^はをに、。]+[はをに、。]?|[はをに、。]/g) ?? [];

const HOURS: readonly (readonly [from: number, word: string])[] = [[18, '夜'], [15, '夕方'], [10, '昼'], [5, '朝'], [0, '夜中']];

/** 目安の時刻（「明日の朝」「日曜の夕方」）。目安なので、時刻までは言わない */
export function timeWord(at: Date, now: Date): string {
  const days = daysBetween(now, at);
  const day = days <= 0 ? '今日' : days === 1 ? '明日' : days === 2 ? 'あさって' : `${'日月火水木金土'.charAt(at.getDay())}曜`;
  return `${day}の${HOURS.find(([from]) => at.getHours() >= from)?.[1] ?? '夜中'}`;
}
