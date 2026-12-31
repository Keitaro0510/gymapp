// 種目ごとに、伸びているか・横ばいか・下がっているかを、直近8回の記録から見分ける（設計書の6章）。純粋な関数だけ。
//
// - 推定1RM は、この判定の中だけで使う。画面に出す文（headline・detail・advice）には書かない（ユーザーの決定。Issue #6）
// - 回数を伸ばしている人を、横ばいと呼ばない。「重さを落とす」は、次にやってみることに出さない
//
// 下の数字は、調査をもとにした目安で、研究で決まった値ではない。変えるときは、ここだけを直す
import { rpeValue } from '../gym-rows.ts';
import { SECONDARY_WEIGHT } from '../load.ts';
import { MUSCLE_LABEL, type Muscle } from '../muscles.ts';
import { daysBetween } from '../stats.ts';
import type { SetEntry, Workout } from '../types.ts';
import { e1rm, exerciseDays, kgText, median } from './history.ts';
import { beats } from './records.ts';
import type { ExerciseDay, PartsByName, PlateauReason, PlateauResult, PlateauStatus } from './types.ts';
import { hasTarget } from './weekly-sets.ts';

/** 新しい4回と、その前の4回を比べる */
const HALF = 4;
const WINDOW = HALF * 2;
/** 最後の記録からこれより空いたら、判定しない（日） */
const STALE_DAYS = 28;
/** 間がこれより空いた所があれば、その前の記録は使わない（日） */
const BREAK_DAYS = 21;
/** 横ばいと言うのに必要な期間（日） */
const MIN_SPAN_DAYS = 21;
/** 最高（推定1RM）が、前のこの倍を超えたら「伸びた」 */
const GAIN_RATIO = 1.01;
/** 1回あたりの伸び（%）が、これ以下なら「伸びていない」 */
const FLAT_SLOPE_PCT = 0.25;
/** 直近のこの回数の中央値が、前の4回の中央値のこの倍以下なら「下がった」 */
const DECLINE_SESSIONS = 3;
const DECLINE_RATIO = 0.95;
/** 回数の中央値がこれ以上違ったら、比べない（重さと回数の組み合わせが、別のものになっている） */
const REPS_SHIFT = 4;

/** 理由: 平均の間隔が、前のこの倍以上で、この日数以上 */
const GAP_RATIO = 1.5;
const GAP_DAYS = 7;
/** 理由: 1回のセット数が、前のこの倍以下 */
const SETS_RATIO = 0.7;
/** 理由: RPE が、前よりこれ以上きつい */
const EFFORT_RISE = 1;
/** 理由: RPE がこれ以下なら、余力がある */
const ROOM_RPE = 7;
/** RPE の理由は、4回のうちこの日数以上に RPE が付いているときだけ使う（1日だけの RPE で決めない） */
const MIN_RPE_DAYS = 2;
/** 理由: 主の部位のセット数（この日数の、週の平均）が、週にこれより少ない */
const VOLUME_DAYS = 28;
const WEEKLY_SETS = 10;

/** 見出しに「◯週間 65kg のまま」と書くのは、この週数から */
const SAME_WEIGHT_WEEKS = 3;
/** 一覧に出すのは、この日数の間にやった種目 */
const REPORT_DAYS = 90;

/** ある時点での、直近8回の見え方 */
interface Look {
  prev: readonly ExerciseDay[];
  recent: readonly ExerciseDay[];
  incomparable: boolean;
  progress: boolean;
  flat: boolean;
  down: boolean;
  slopePct: number | null;
}

/** ある種目が、直近8回で伸びているか・横ばいか・下がっているか */
export function detectPlateau(workouts: readonly Workout[], exercise: string, now: Date, partsByName: PartsByName): PlateauResult {
  const all = exerciseDays(workouts, exercise);
  // 自重や13回以上が中心の種目は、推定1RM が出ないので、回数だけで比べる
  const latest = all.slice(-WINDOW);
  const byReps = latest.filter(d => d.e1rm !== null).length * 2 <= latest.length;
  const used = afterLastBreak(byReps ? all : all.filter(d => d.e1rm !== null));
  const last = used[used.length - 1];
  const shown = used.slice(-WINDOW);
  const base = { exercise, sessions: shown.length, spanDays: spanOf(shown) };
  if (!last || used.length < WINDOW || daysBetween(last.date, now) > STALE_DAYS) {
    return { ...base, status: 'insufficient', recentBest: null, previousBest: null, topKg: null, slopePct: null, ...NOTHING_TO_SAY };
  }
  const look = lookAt(all, used, byReps);
  // 1回だけの調子で決めないように、最後の1回を除いた「1回前」でも同じかを見る
  const before = used.length > WINDOW ? lookAt(all.filter(d => d.date < last.date), used.slice(0, -1), byReps) : null;
  const status = statusOf(look, before);
  return {
    ...base, status,
    recentBest: byReps ? null : maxOf(look.recent.map(d => d.e1rm)),
    previousBest: byReps ? null : maxOf(look.prev.map(d => d.e1rm)),
    topKg: topOf(look.recent),
    slopePct: look.slopePct,
    ...(status === 'plateau' || status === 'decline'
      ? { headline: headlineOf(status, all, used, look), ...explain(all, look, byReps, () => weeklySetsOf(workouts, partsByName, exercise, now)) }
      : NOTHING_TO_SAY),
  };
}

const NOTHING_TO_SAY = { reason: null, headline: null, detail: null, advice: null };

/** 直近90日にやった種目の一覧。低下 → 横ばい → 伸び → ほか の順（同じなら、よくやっている順） */
export function plateauReport(workouts: readonly Workout[], now: Date, partsByName: PartsByName): PlateauResult[] {
  const recent = workouts.filter(w => daysBetween(new Date(w.date), now) < REPORT_DAYS);
  const names = [...new Set(recent.flatMap(w => w.sets.map(s => s.ex)))];
  return names
    .map(ex => ({ days: exerciseDays(recent, ex).length, result: detectPlateau(workouts, ex, now, partsByName) }))
    .filter(r => r.days > 0)
    .sort((a, b) => ORDER[a.result.status] - ORDER[b.result.status] || b.days - a.days || a.result.exercise.localeCompare(b.result.exercise, 'ja'))
    .map(r => r.result);
}

const ORDER: Record<PlateauStatus, number> = { decline: 0, plateau: 1, progress: 2, candidate: 3, steady: 3, incomparable: 3, insufficient: 3 };

// ===== 見分け =====

function lookAt(all: readonly ExerciseDay[], used: readonly ExerciseDay[], byReps: boolean): Look {
  const days = used.slice(-WINDOW);
  const prev = days.slice(0, HALF), recent = days.slice(HALF);
  const start = recent[0]?.date ?? new Date(0);
  // 自己新は、推定1RM の出ない日（13回以上に伸ばした日）も見る
  const newBest = all.some((d, i) => d.date >= start && isNewBest(all.slice(0, i), d));
  const sameKg = heaviestShared(prev, recent);
  const moreReps = sameKg !== null && mostReps(recent, sameKg) > mostReps(prev, sameKg);
  const shifted = Math.abs((median(repsOf(prev)) ?? 0) - (median(repsOf(recent)) ?? 0)) >= REPS_SHIFT;
  const longEnough = spanOf(days) >= MIN_SPAN_DAYS;

  if (byReps) {
    // 回数の伸びそのものを見るので、回数が大きく変わっていても、増えていれば「伸びた」
    const progress = moreReps || newBest;
    const incomparable = !progress && shifted;
    const flat = !progress && !incomparable && longEnough && sameKg !== null && topOf(recent) <= topOf(prev);
    return { prev, recent, incomparable, progress, flat, down: false, slopePct: null };
  }

  const values = days.map(d => d.e1rm).filter(v => v !== null);
  const slopePct = theilSen(values) / (median(values) ?? 1) * 100;
  const bestBefore = maxOf(prev.map(d => d.e1rm)) ?? 0, best = maxOf(recent.map(d => d.e1rm)) ?? 0;
  // いちばん重い重さのまま回数を伸ばした人は、比べられる（60kg で 8回 → 12回）
  const incomparable = shifted && !(moreReps && sameKg === topOf(prev));
  const progress = !incomparable && (newBest || best > bestBefore * GAIN_RATIO);
  const open = !incomparable && !progress;
  const level = (values: number[]): number => median(values) ?? 0;
  return {
    prev, recent, incomparable, progress, slopePct,
    flat: open && longEnough && slopePct <= FLAT_SLOPE_PCT,
    down: open && level(values.slice(-DECLINE_SESSIONS)) <= level(values.slice(0, HALF)) * DECLINE_RATIO + 1e-9, // 小数の誤差で、ちょうどの所を外さない
  };
}

/** 横ばい・低下は、今と1回前の両方で成り立ったときだけ。片方だけなら candidate（画面では知らせない） */
function statusOf(look: Look, before: Look | null): PlateauStatus {
  if (look.incomparable) return 'incomparable';
  if (look.progress) return 'progress';
  if (look.down && before?.down) return 'decline';
  if (look.flat && before?.flat) return 'plateau';
  return look.down || look.flat ? 'candidate' : 'steady';
}

/** それより前の全部の日と比べて、重さか回数の自己新か（推定1RM は1%を超えたとき）。どちらの日も、本番のセットだけを見る */
function isNewBest(before: readonly ExerciseDay[], day: ExerciseDay): boolean {
  const sets = workingOf(before);
  if (day.working.some(s => beats(sets, s))) return true;
  const best = maxOf(before.map(d => d.e1rm));
  return best !== null && day.e1rm !== null && day.e1rm > best * GAIN_RATIO;
}

/** 間が21日より空いた所があれば、そのあとだけ */
function afterLastBreak(days: readonly ExerciseDay[]): readonly ExerciseDay[] {
  let from = 0;
  days.forEach((d, i) => {
    const prev = days[i - 1];
    if (prev && daysBetween(prev.date, d.date) > BREAK_DAYS) from = i;
  });
  return days.slice(from);
}

// ===== 見出し・理由・次にやってみること =====

function headlineOf(status: PlateauStatus, all: readonly ExerciseDay[], used: readonly ExerciseDay[], look: Look): string {
  if (status === 'decline') return '直近の記録が下がっています';
  const kg = topOf(look.recent);
  if (kg > 0 && kg === topOf(look.prev)) {
    const weeks = weeksAt(all.filter(d => d.date >= (used[0] as ExerciseDay).date), kg);
    if (weeks >= SAME_WEIGHT_WEEKS) return `${weeks}週間 ${kgText(kg)}kg のまま`;
  }
  return `直近${WINDOW}回は横ばいです`;
}

/** いちばん重い重さが kg になってから、最後の記録までの週数（もっと重い日があれば、そのあとから数える） */
function weeksAt(days: readonly ExerciseDay[], kg: number): number {
  let since: Date | null = null;
  for (let i = days.length - 1; i >= 0; i--) {
    const day = days[i] as ExerciseDay;
    if (day.topKg > kg) break;
    if (day.topKg === kg) since = day.date;
  }
  return since ? Math.floor(daysBetween(since, (days[days.length - 1] as ExerciseDay).date) / 7) : 0;
}

interface Why { reason: PlateauReason; detail: string; advice: string }

/** 考えられる理由を1つと、次にやってみること。上から順に、最初に当てはまるもの */
function explain(all: readonly ExerciseDay[], look: Look, byReps: boolean, volume: () => { muscle: Muscle; perWeek: number } | null): Why {
  const { prev, recent } = look;
  const prevGap = meanGap(all, prev[0], prev[HALF - 1]), gap = meanGap(all, prev[HALF - 1], recent[HALF - 1]);
  if (gap >= prevGap * GAP_RATIO && gap >= GAP_DAYS) {
    const days = Math.max(1, Math.round(prevGap));
    return { reason: 'frequency', detail: `間隔が平均${days}日から${Math.round(gap)}日に空いています`, advice: `間隔を${days}日くらいに戻してみる` };
  }

  const prevSets = meanSets(prev), sets = meanSets(recent);
  if (sets <= prevSets * SETS_RATIO) {
    return { reason: 'sets', detail: `1回のセット数が、平均${oneDecimal(prevSets)}から${oneDecimal(sets)}に減っています`, advice: `1回${Math.round(prevSets)}セットに戻してみる` };
  }

  const prevRpe = usualRpe(prev), rpe = usualRpe(recent);
  if (prevRpe !== null && rpe !== null && rpe - prevRpe >= EFFORT_RISE) {
    return { reason: 'effort', detail: `きつさ（RPE）が、${oneDecimal(prevRpe)}から${oneDecimal(rpe)}に上がっています`, advice: '次の1回は、セット数を半分くらいにして様子を見る' };
  }

  const weekly = volume();
  if (weekly && hasTarget(weekly.muscle) && weekly.perWeek < WEEKLY_SETS) {
    return {
      reason: 'volume',
      detail: `${MUSCLE_LABEL[weekly.muscle]}は、直近${VOLUME_DAYS / 7}週で週に平均${oneDecimal(weekly.perWeek)}セットです`,
      advice: `1回に1〜2セット足してみる（目安は週${WEEKLY_SETS}セット以上）`,
    };
  }

  if (rpe !== null && rpe <= ROOM_RPE) {
    return { reason: 'room', detail: `きつさ（RPE）は${oneDecimal(rpe)}くらいで、余力がありそうです`, advice: '最後のセットで、あと1〜2回を狙ってみる' };
  }

  const from = bestText(prev, look, byReps), to = bestText(recent, look, byReps);
  return {
    reason: 'variation',
    detail: from === to ? `前の${HALF}回も直近${HALF}回も、最高は${to}です` : `前の${HALF}回の最高は${from}、直近${HALF}回は${to}です`,
    advice: changeAdvice(topOf(recent), median(repsOf(recent)) ?? 0),
  };
}

/** やり方を変える案。いまと違う回数の帯か、似た種目 */
function changeAdvice(topKg: number, reps: number): string {
  if (topKg > 0) return `${reps > 8 && reps <= 12 ? '12〜15回' : '8〜12回'}の帯を、4週間ためす。似た種目に替えるのも手`;
  return reps > 12 ? '重りを足して、8〜12回の帯を4週間ためす' : '似た種目に、4週間替えてみる'; // 自重は、軽くして回数を増やすことができない
}

/** その4回でいちばんよかったセット（65kg×8回） */
function bestText(days: readonly ExerciseDay[], look: Look, byReps: boolean): string {
  const sharedKg = byReps ? heaviestShared(look.prev, look.recent) : null;
  const best = sharedKg !== null
    ? { kg: sharedKg, reps: mostReps(days, sharedKg) }
    : days.reduce((a, d) => (d.e1rm ?? 0) > (a.e1rm ?? 0) ? d : a).working.reduce((a, s) => score(s) > score(a) ? s : a);
  return `${best.kg > 0 ? `${kgText(best.kg)}kg` : '自重'}×${best.reps}回`;
}
const score = (s: SetEntry): number => e1rm(s.kg, s.reps) ?? 0;

/** 主の部位の、直近4週の週あたりのセット数（主の部位1・補助0.5）。部位のない種目は null */
function weeklySetsOf(workouts: readonly Workout[], partsByName: PartsByName, exercise: string, now: Date): { muscle: Muscle; perWeek: number } | null {
  const muscle = partsByName.get(exercise)?.primary;
  if (!muscle) return null;
  let sets = 0;
  for (const w of workouts) {
    const ago = daysBetween(new Date(w.date), now);
    if (!(ago >= 0 && ago < VOLUME_DAYS)) continue;
    for (const s of w.sets) {
      const parts = partsByName.get(s.ex);
      if (!parts?.primary) continue;
      if (parts.primary === muscle) sets += 1;
      else if (parts.secondary.includes(muscle)) sets += SECONDARY_WEIGHT;
    }
  }
  return { muscle, perWeek: sets / (VOLUME_DAYS / 7) };
}

// ===== 小さな計算 =====

const spanOf = (days: readonly ExerciseDay[]): number =>
  days.length ? daysBetween((days[0] as ExerciseDay).date, (days[days.length - 1] as ExerciseDay).date) : 0;
const topOf = (days: readonly ExerciseDay[]): number => Math.max(0, ...days.map(d => d.topKg));
const workingOf = (days: readonly ExerciseDay[]): SetEntry[] => days.flatMap(d => d.working);
const repsOf = (days: readonly ExerciseDay[]): number[] => workingOf(days).map(s => s.reps);
const meanSets = (days: readonly ExerciseDay[]): number => workingOf(days).length / days.length;
const oneDecimal = (n: number): string => String(Math.round(n * 10) / 10);

function maxOf(values: readonly (number | null)[]): number | null {
  const v = values.filter(n => n !== null);
  return v.length ? Math.max(...v) : null;
}

/** kg での最多回数（その重さのセットがなければ 0） */
const mostReps = (days: readonly ExerciseDay[], kg: number): number =>
  Math.max(0, ...workingOf(days).filter(s => s.kg === kg).map(s => s.reps));

/** 両方で使った、いちばん重い重さ。なければ null */
function heaviestShared(a: readonly ExerciseDay[], b: readonly ExerciseDay[]): number | null {
  const kgs = new Set(workingOf(b).map(s => s.kg));
  return maxOf(workingOf(a).map(s => s.kg).filter(kg => kgs.has(kg)));
}

/** from の日から to の日までの、平均の間隔（日）。推定1RM の出ない日も、やった日として数える */
function meanGap(all: readonly ExerciseDay[], from: ExerciseDay | undefined, to: ExerciseDay | undefined): number {
  if (!from || !to) return 0;
  return daysBetween(from.date, to.date) / Math.max(1, all.filter(d => d.date > from.date && d.date <= to.date).length);
}

/** RPE の中央値。RPE の付いた日が少なければ null */
function usualRpe(days: readonly ExerciseDay[]): number | null {
  if (days.filter(d => d.medianRpe !== null).length < MIN_RPE_DAYS) return null;
  return median(workingOf(days).map(s => rpeValue(s.rpe)).filter(v => v !== null));
}

/** 1つずつの傾きの中央値（Theil–Sen）。1日だけ大きく外れても、引っぱられにくい */
function theilSen(values: readonly number[]): number {
  const slopes: number[] = [];
  values.forEach((v, i) => { for (let j = 0; j < i; j++) slopes.push((v - (values[j] as number)) / (i - j)); });
  return median(slopes) ?? 0;
}
