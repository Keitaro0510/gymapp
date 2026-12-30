// 分析の画面に出す数字。DOM にも React にも触れない純粋な関数だけ。
// 数え方は、今までの統計と同じもの（src/stats.ts・src/load.ts）を使い、ここでは画面の形に並べる
import { dayKey } from '../../clock.ts';
import { dayEfforts } from '../../coach/effort.ts';
import { exerciseDays, kgText } from '../../coach/history.ts';
import type { ExerciseDay, PartsByName, VolumeBand } from '../../coach/types.ts';
import { weeklySets } from '../../coach/weekly-sets.ts';
import { groupShares, muscleLoadRange, muscleShares } from '../../load.ts';
import { MUSCLE_LABEL, type Muscle } from '../../muscles.ts';
import { addDays, bestSeries, daysBetween, formatDiff, muscleGaps, percentile90, periodStart, shiftPeriod, volume, type PeriodComparison, type PeriodKind } from '../../stats.ts';
import type { Workout } from '../../types.ts';

const startOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const round2 = (n: number): number => Math.round(n * 100) / 100;

// ---------- 種目ごとの推移 ----------

/** ある種目の、1日の最高 */
export interface DayBest {
  date: Date;
  kg: number;
  /** その重さで、いちばん多くできた回数 */
  reps: number;
  /** 線の高さ。重さか、回数（自重だけの種目） */
  v: number;
  /** それまでの最高を超えた日（最初の日は、基準なので false） */
  pr: boolean;
  /** 更新した日の、上がった分 */
  gain: number;
}
export interface ExerciseSeries {
  name: string;
  unit: 'kg' | '回';
  /** 古い順 */
  days: DayBest[];
  /** 今の最高を出した日の番号（最後に更新した日）。記録がなければ -1 */
  best: number;
}

/** 日ごとの最高の推移。0kg の記録しかない種目（自重）は、回数の推移にする */
export function exerciseSeries(workouts: Workout[], name: string): ExerciseSeries {
  const points = bestSeries(workouts, name).filter(p => [p.date.getTime(), p.kg, p.reps].every(Number.isFinite));
  const byReps = points.length > 0 && points.every(p => p.kg === 0);
  let max = 0;
  const days = points.map((p, i): DayBest => {
    const v = byReps ? p.reps : p.kg;
    const pr = i > 0 && v > max;
    const gain = pr ? round2(v - max) : 0;
    max = Math.max(max, v);
    return { date: p.date, kg: p.kg, reps: p.reps, v, pr, gain };
  });
  return { name, unit: byReps ? '回' : 'kg', days, best: bestIn(days, 0) };
}

/** from 番目から後ろで、最高に最初に届いた日の番号。なければ -1 */
export function bestIn(days: readonly DayBest[], from: number): number {
  let best = -1;
  for (let i = Math.max(0, from); i < days.length; i++) if (best < 0 || (days[i] as DayBest).v > (days[best] as DayBest).v) best = i;
  return best;
}

/** 更新した日（新しい順） */
export const recordsOf = (s: ExerciseSeries, limit: number): DayBest[] => s.days.filter(d => d.pr).slice(-limit).reverse();

export type BestRange = '3m' | 'all';
const monthsAgo = (now: Date, n: number): Date => new Date(now.getFullYear(), now.getMonth() - n, now.getDate());

/** 見せる範囲に入る、最初の日の番号。1つも入らなければ days.length */
export function firstVisible(days: readonly DayBest[], range: BestRange, now: Date): number {
  if (range === 'all') return 0;
  const from = monthsAgo(now, 3), i = days.findIndex(d => d.date >= from);
  return i < 0 ? days.length : i;
}

/** 最後の記録からの空きが、全体のこの割合を超えたら、右の端を今日ではなく最後の記録にする（やめた種目の線が、左に押しつぶされないように） */
const MAX_BLANK = .25;

/** グラフに見せる期間（時刻）。右の端は今日 */
export function windowOf(days: readonly DayBest[], range: BestRange, now: Date): { from: number; to: number } {
  const today = startOfDay(now).getTime();
  const first = days[0]?.date.getTime() ?? today, last = days[days.length - 1]?.date.getTime() ?? today;
  const from = monthsAgo(now, 3).getTime();
  if (range === '3m' && first < from) return { from, to: Math.max(today, last) };
  return { from: first, to: today - last > (today - first) * MAX_BLANK ? last : Math.max(today, last) };
}

// ---------- 伸び ----------

export interface Growth { gain: number; unit: 'kg' | '回'; from: string; to: string }
/** 比べる回数。直近4回と、その前の4回（停滞の見分け src/coach/plateau.ts と同じ） */
const HALF = 4;

/** 直近4回で、最高の重さがどれだけ上がったか。上がっていなければ、同じ重さでの回数。どちらも増えていなければ null */
export function growthOf(workouts: readonly Workout[], name: string): Growth | null {
  const days = exerciseDays(workouts, name).slice(-HALF * 2);
  const before = days.slice(0, -HALF), recent = days.slice(-HALF);
  if (before.length < HALF) return null;
  const top = (d: readonly ExerciseDay[]): number => Math.max(...d.map(x => x.topKg));
  const kg0 = top(before), kg1 = top(recent);
  if (kg1 > kg0) return { gain: round2(kg1 - kg0), unit: 'kg', from: `${kgText(kg0)}kg`, to: `${kgText(kg1)}kg` };
  const mostReps = (d: readonly ExerciseDay[], kg: number): number => Math.max(0, ...d.flatMap(x => x.sets).filter(s => s.kg === kg).map(s => s.reps));
  const shared = [...new Set(recent.flatMap(d => d.sets.map(s => s.kg)))].sort((a, b) => b - a);
  for (const kg of shared) {
    const r0 = mostReps(before, kg), r1 = mostReps(recent, kg);
    if (!r0 || r1 <= r0) continue;
    const at = kg > 0 ? `${kgText(kg)}kg` : '自重';
    return { gain: r1 - r0, unit: '回', from: `${at} × ${r0}回`, to: `${at} × ${r1}回` };
  }
  return null;
}

// ---------- 量 ----------

export interface CompareRow {
  id: 'days' | 'volume' | 'sets' | 'records';
  cur: number;
  prev: number;
  /** 「+2」「−12.5%」「±0」。前が 0 で、割合にできないときは空 */
  diff: string;
  /** 前を 1 としたときの、今の割合。前が 0 なら、記録があれば 2（上のふちまで） */
  part: number;
}

/** 今の期間（今日まで）と、前の期間の同じ日数までの、4つの比較 */
export function compareRows({ cur, prev }: Pick<PeriodComparison, 'cur' | 'prev'>): CompareRow[] {
  const row = (id: CompareRow['id'], a: number, b: number): CompareRow => {
    const diff = formatDiff(id === 'volume' ? 'volume' : 'count', a, b);
    return { id, cur: a, prev: b, diff: diff === 'NEW' ? '' : diff.replace('-', '−'), part: b > 0 ? a / b : a > 0 ? 2 : 0 };
  };
  return [row('days', cur.days, prev.days), row('volume', cur.totalWeight, prev.totalWeight), row('sets', cur.totalSets, prev.totalSets), row('records', cur.prCount, prev.prCount)];
}

// ---------- 1年の濃淡 ----------

export interface HeatDay {
  date: Date;
  /** 左から何列目（週）・上から何行目（月曜 0 … 日曜 6） */
  col: number;
  row: number;
  /** 0（記録なし）〜5。その人の、上位10%の日を 5 とする。自重だけの日も、記録があれば 1 以上 */
  level: number;
  trained: boolean;
  volume: number;
  sets: number;
  future: boolean;
}
export const HEAT_WEEKS = 52;
export const HEAT_LEVELS = 5;

/** 直近52週の、日ごとの濃さ。今の週が最後の列 */
export function heatDays(workouts: Workout[], now: Date): HeatDay[] {
  const efforts = dayEfforts(workouts), ref = percentile90([...efforts.values()]);
  const totals = new Map<string, { volume: number; sets: number }>();
  for (const w of workouts) {
    const key = dayKey(new Date(w.date)), t = totals.get(key) ?? { volume: 0, sets: 0 };
    totals.set(key, { volume: t.volume + volume(w), sets: t.sets + w.sets.length });
  }
  const start = shiftPeriod('week', periodStart('week', now), 1 - HEAT_WEEKS), today = startOfDay(now);
  return Array.from({ length: HEAT_WEEKS * 7 }, (_, i): HeatDay => {
    const date = addDays(start, i), key = dayKey(date), effort = efforts.get(key), t = totals.get(key);
    return {
      date, col: Math.floor(i / 7), row: i % 7,
      level: effort === undefined ? 0 : Math.max(1, Math.ceil(Math.min(1, effort / ref) * HEAT_LEVELS)),
      trained: effort !== undefined, volume: t?.volume ?? 0, sets: t?.sets ?? 0, future: date > today,
    };
  });
}

// ---------- 部位 ----------

export interface MuscleRow {
  muscle: Muscle;
  label: string;
  /** 直近7日のセット数（主1・補助0.5） */
  sets: number;
  band: VolumeBand;
  /** 主に使う種目で、最後にやってから何日。一度もなければ null */
  days: number | null;
  /** 主に使う種目の記録はないが、補助としては動かしたことがある */
  aided: boolean;
}

export function muscleRows(workouts: Workout[], partsByName: PartsByName, now: Date): MuscleRow[] {
  const gaps = new Map(muscleGaps(workouts, partsByName, now).map(g => [g.muscle, g.days]));
  const helped = new Set([...new Set(workouts.flatMap(w => w.sets.map(s => s.ex)))].flatMap(ex => partsByName.get(ex)?.secondary ?? []));
  return weeklySets(workouts, partsByName, now).map(m => {
    const days = gaps.get(m.muscle) ?? null;
    return { ...m, label: MUSCLE_LABEL[m.muscle], days, aided: days === null && helped.has(m.muscle) };
  });
}

export interface Share {
  /** 押す・引く・脚・体幹 */
  groups: { id: string; label: string; share: number }[];
  /** 使った部位だけが入る */
  muscles: Map<Muscle, number>;
  /** 部位が未設定で、数えていない種目 */
  unset: string[];
  /** 1つも数えられるものがない */
  empty: boolean;
}

/** 今週・今月（今日まで）の、部位ごとのボリュームの割合。補助の部位は50%で数える */
export function shareOf(workouts: Workout[], partsByName: PartsByName, kind: PeriodKind, now: Date): Share {
  const load = muscleLoadRange(workouts, partsByName, periodStart(kind, now), addDays(startOfDay(now), 1));
  return { groups: groupShares(load), muscles: muscleShares(load), unset: load.unset, empty: load.max <= 0 };
}

// ---------- 全期間 ----------

export interface SumPoint {
  date: Date;
  /** その日までに上げた重さの合計（kg） */
  volume: number;
  sets: number;
  sessions: number;
}

/** はじめからの積み上げ。記録した日ごとに1点（古い順） */
export function cumulative(workouts: Workout[]): SumPoint[] {
  const byDay = new Map<number, SumPoint>();
  for (const w of workouts) {
    const date = startOfDay(new Date(w.date)), t = date.getTime();
    if (Number.isNaN(t)) continue;
    const p = byDay.get(t) ?? { date, volume: 0, sets: 0, sessions: 0 };
    byDay.set(t, { date, volume: p.volume + volume(w), sets: p.sets + w.sets.length, sessions: p.sessions + 1 });
  }
  const sum = { volume: 0, sets: 0, sessions: 0 };
  return [...byDay.values()].sort((a, b) => a.date.getTime() - b.date.getTime()).map(p => {
    sum.volume += p.volume; sum.sets += p.sets; sum.sessions += p.sessions;
    return { date: p.date, ...sum };
  });
}

export interface RecapEntry { period: 'year' | 'month'; start: string; label: string }

/** ふり返りの入口。記録のある期間だけ。1月は去年を、今月にまだ記録がなければ先月を開く */
export function recapEntries(workouts: readonly Workout[], now: Date): RecapEntry[] {
  const dates = workouts.map(w => new Date(w.date));
  const has = (from: Date, to: Date): boolean => dates.some(d => d >= from && d < to);
  const y = now.getFullYear(), m = now.getMonth(), out: RecapEntry[] = [];
  const year = (m === 0 ? [y - 1, y] : [y]).find(n => has(new Date(n, 0, 1), new Date(n + 1, 0, 1)));
  if (year !== undefined) out.push({ period: 'year', start: `${year}-01-01`, label: `${year}年のふり返り` });
  const month = [new Date(y, m, 1), new Date(y, m - 1, 1)].find(d => has(d, new Date(d.getFullYear(), d.getMonth() + 1, 1)));
  if (month) out.push({ period: 'month', start: dayKey(month), label: `${month.getMonth() + 1}月のふり返り` });
  return out;
}

/** 最後にやってから何日（端末の日付で） */
export const daysAgo = (d: Date, now: Date): number => daysBetween(d, now);
