// 月・年のふり返りと、記録の初日からの早送り。DOM にも通信にも触れない純粋な関数。
// 日数・セット・重さは、カレンダーの月の合計（stats.ts の summarizeRange）と同じ数え方
import { muscleLoadRange, muscleShares } from '../load.ts';
import type { Muscle } from '../muscles.ts';
import { addDays, dayKey, daysBetween, percentile90, periodStart, summarizeRange } from '../stats.ts';
import type { Workout } from '../types.ts';
import { datedWorkouts, weightGains, type Dated, type Gain } from './common.ts';
import { muscleEfforts, typicalSetVolume } from './effort.ts';
import type { Levels, PartsByName } from './types.ts';

const TOP_COUNT = 5;

export interface Recap {
  kind: 'month' | 'year';
  /** [start, end)。途中の期間の end は、明日の0時（今日まで） */
  start: Date;
  end: Date;
  days: number;
  /** 記録の数（同じ日に2回やったら2） */
  sessions: number;
  sets: number;
  reps: number;
  /** 重さ×回数の合計（kg） */
  volume: number;
  /** 所要時間の付いた記録の合計（秒）。1つもなければ null */
  durationSec: number | null;
  /** 前の月・前の年。途中の期間は、前も同じ日数までで数える。前の期間に記録がなければ null */
  prev: { days: number; volume: number } | null;
  /** セットの多い順に5つ */
  topExercises: { name: string; sets: number; volume: number }[];
  /** 最高の重さが上がった種目。上がり幅の大きい順に5つ */
  records: Gain[];
  /** 部位ごとの割合（合計1。多い順）。分析の「割合」と同じ、重さ×回数での数え方（自重の種目しかない期間だけ、仮の重さで数える） */
  muscles: { muscle: Muscle; share: number }[];
  /** 体の光（いちばん多く使った部位が1）。自重の種目も数える（effort.ts） */
  levels: Levels;
  /** いちばん多くやった曜日（0 = 日曜）。記録がなければ null */
  busiestWeekday: number | null;
  /** 1回以上やった週（月曜から）が、続いた最長 */
  streakWeeks: number;
}

const periodOf = (kind: 'month' | 'year', d: Date, shift = 0): Date =>
  kind === 'month' ? new Date(d.getFullYear(), d.getMonth() + shift, 1) : new Date(d.getFullYear() + shift, 0, 1);

/** start を含む月・年のふり返り。まだ終わっていない期間は、今日まで */
export function recap(workouts: readonly Workout[], partsByName: PartsByName, kind: 'month' | 'year', start: Date, now: Date): Recap {
  const from = periodOf(kind, start), next = periodOf(kind, start, 1), tomorrow = addDays(now, 1);
  const end = next <= tomorrow ? next : tomorrow > from ? tomorrow : from;
  const inRange = datedWorkouts(workouts, end, from);
  const sum = summarizeRange([...workouts], from, end);
  const durations = inRange.map(x => x.w.durationSec ?? 0).filter(v => v > 0);

  const top = new Map<string, { name: string; sets: number; volume: number }>();
  for (const { w } of inRange) for (const s of w.sets) {
    let t = top.get(s.ex);
    if (!t) top.set(s.ex, t = { name: s.ex, sets: 0, volume: 0 });
    t.sets++;
    t.volume += s.kg * s.reps;
  }
  const efforts = muscleEfforts(inRange, partsByName, typicalSetVolume(workouts));
  const most = Math.max(0, ...efforts.values()), total = [...efforts.values()].reduce((a, b) => a + b, 0);
  const lifted = muscleShares(muscleLoadRange([...workouts], partsByName, from, end));
  const shares = [...lifted.values()].some(v => v > 0) ? [...lifted] : [...efforts].map(([m, v]) => [m, v / total] as const);

  return {
    kind, start: from, end,
    days: sum.days, sessions: inRange.length, sets: sum.totalSets, reps: sum.totalReps, volume: sum.totalWeight,
    durationSec: durations.length ? durations.reduce((a, b) => a + b, 0) : null,
    prev: previous(workouts, kind, from, end, next),
    topExercises: [...top.values()].sort((a, b) => b.sets - a.sets || b.volume - a.volume || (a.name < b.name ? -1 : 1)).slice(0, TOP_COUNT),
    records: weightGains(workouts, from, end).slice(0, TOP_COUNT),
    muscles: shares.filter(([, share]) => share > 0).map(([muscle, share]) => ({ muscle, share })).sort((a, b) => b.share - a.share),
    levels: Object.fromEntries([...efforts].map(([m, v]) => [m, v / most])) as Levels,
    busiestWeekday: busiestWeekday(inRange),
    streakWeeks: streakWeeks(inRange),
  };
}

function previous(workouts: readonly Workout[], kind: 'month' | 'year', from: Date, end: Date, next: Date): Recap['prev'] {
  const start = periodOf(kind, from, -1);
  if (!datedWorkouts(workouts, from, start).length) return null;
  const same = end < next ? addDays(start, daysBetween(from, end)) : from;
  const s = summarizeRange([...workouts], start, same < from ? same : from);
  return { days: s.days, volume: s.totalWeight };
}

/** 曜日ごとの日数がいちばん多い曜日。同じなら、月曜から数えて先の曜日 */
function busiestWeekday(dated: readonly Dated[]): number | null {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  const days = new Map(dated.map(x => [dayKey(x.at), x.at.getDay()]));
  for (const d of days.values()) (counts[d] as number)++;
  const best = [1, 2, 3, 4, 5, 6, 0].reduce((a, d) => ((counts[d] as number) > (counts[a] as number) ? d : a));
  return days.size ? best : null;
}

function streakWeeks(dated: readonly Dated[]): number {
  const weeks = [...new Set(dated.map(x => periodStart('week', x.at).getTime()))]; // 古い順
  let best = 0, run = 0;
  weeks.forEach((t, i) => {
    run = i && addDays(new Date(weeks[i - 1] as number), 7).getTime() === t ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

export interface LoadFrame {
  /** この週の、最後の日（端末の日付の0時） */
  date: Date;
  /** この週に使った部位の濃さ。「よくやった週のいちばん濃い部位」（週ごとの上位10%）を1とする */
  levels: Levels;
  /** start からの積み上げ */
  days: number;
  volume: number;
}

/** 体の早送り: start の日から end の前まで、1週（月曜から）ごとに1枚。記録のない週も1枚入る */
export function loadTimeline(workouts: readonly Workout[], partsByName: PartsByName, start: Date, end: Date): LoadFrame[] {
  if (Number.isNaN(start.getTime()) || !(end > start)) return [];
  const from = addDays(start, 0); // 始まりの日の0時から
  const byWeek = new Map<number, Dated[]>();
  for (const x of datedWorkouts(workouts, end, from)) {
    const week = periodStart('week', x.at).getTime();
    byWeek.set(week, [...(byWeek.get(week) ?? []), x]);
  }
  const typical = typicalSetVolume(workouts);
  const lastDay = addDays(new Date(end.getTime() - 1), 0);
  const frames: LoadFrame[] = [];
  const efforts: Map<Muscle, number>[] = [];
  let days = 0, volume = 0;
  for (let week = periodStart('week', from); week < end; week = addDays(week, 7)) {
    const list = byWeek.get(week.getTime()) ?? [];
    days += new Set(list.map(x => dayKey(x.at))).size;
    volume += list.reduce((a, x) => a + x.w.sets.reduce((b, s) => b + s.kg * s.reps, 0), 0);
    const sunday = addDays(week, 6);
    frames.push({ date: sunday < lastDay ? sunday : lastDay, levels: {}, days, volume });
    efforts.push(muscleEfforts(list, partsByName, typical));
  }
  const ref = percentile90(efforts.map(m => Math.max(0, ...m.values())));
  frames.forEach((f, i) => {
    f.levels = Object.fromEntries([...(efforts[i] as Map<Muscle, number>)].map(([m, v]) => [m, Math.min(1, v / ref)])) as Levels;
  });
  return frames;
}
