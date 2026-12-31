// カレンダーと履歴の、並べ方と文。DOM にも React にも触れない
import { dayKey } from '../../clock.ts';
import { kgText } from '../../coach/common.ts';
import { setEffort, typicalSetVolume } from '../../coach/effort.ts';
import type { PartsByName } from '../../coach/types.ts';
import { rpeValue } from '../../gym-rows.ts';
import type { Muscle } from '../../muscles.ts';
import { groupByExercise, percentile90, volume } from '../../stats.ts';
import type { SetEntry, StoredWorkout } from '../../types.ts';

// ---------- 月と日 ----------

/** 月の通し番号（年をまたいで、前後の月を足し引きできる） */
export const monthIndex = (d: Date): number => d.getFullYear() * 12 + d.getMonth();
/** 通し番号から、その月の1日 */
export const monthStart = (i: number): Date => new Date(Math.floor(i / 12), i % 12, 1);
/** 月曜から並べたときの、週の数（4〜6） */
export function weekRows(i: number): number {
  const first = monthStart(i), days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return Math.ceil(((first.getDay() + 6) % 7 + days) / 7);
}

const WEEK = '日月火水木金土';
/** 12月28日（月） */
export const dateText = (d: Date): string => `${d.getMonth() + 1}月${d.getDate()}日（${WEEK[d.getDay()]}）`;
export const weekdayText = (d: Date): string => `${WEEK[d.getDay()]}曜`;
export const timeText = (d: Date): string => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
/** 'YYYY-MM-DD' を、その日の0時に */
export function dayFromKey(key: string): Date {
  const [y = 0, m = 1, d = 1] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** 所要時間。42分・1時間12分。測っていなければ null */
export function durationText(sec: number | null | undefined): string | null {
  if (!sec || !(sec > 0)) return null;
  const min = Math.round(sec / 60);
  if (min < 1) return '1分未満';
  return min < 60 ? `${min}分` : `${Math.floor(min / 60)}時間${min % 60 ? `${min % 60}分` : ''}`;
}

// ---------- 日ごと ----------

export interface Book {
  /** 'YYYY-MM-DD' → その日の記録（古い順。同じ日に2回なら2つ） */
  days: ReadonlyMap<string, readonly StoredWorkout[]>;
  /** 記録の id → 水の高さ 0〜1（その人の、よくやった回を1とする。自重のセットも数える） */
  water: ReadonlyMap<string, number>;
  /** 'YYYY-MM-DD' → その日の水の高さ 0〜1 */
  dayWater: ReadonlyMap<string, number>;
  /** 記録のある最初の月と最後の月（通し番号）。記録がなければ null */
  first: number | null;
  last: number | null;
}

/** 日ごとにまとめる。水の高さは「量の多い順に上位10%の日」を、いっぱいとする */
export function makeBook(workouts: readonly StoredWorkout[]): Book {
  const typical = typicalSetVolume(workouts);
  const days = new Map<string, StoredWorkout[]>(), effort = new Map<string, number>();
  let first: number | null = null, last: number | null = null;
  const dated = workouts.map(w => ({ w, at: new Date(w.date) })).filter(x => !Number.isNaN(x.at.getTime())).sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const { w, at } of dated) {
    const key = dayKey(at), month = monthIndex(at);
    days.set(key, [...(days.get(key) ?? []), w]);
    effort.set(w.id, w.sets.reduce((a, s) => a + setEffort(s, typical), 0));
    first ??= month;
    last = month;
  }
  const sum = (list: readonly StoredWorkout[]): number => list.reduce((a, w) => a + (effort.get(w.id) ?? 0), 0);
  const full = percentile90([...days.values()].map(sum)) || 1;
  const level = (v: number): number => Math.min(1, Math.max(.02, v / full)); // セットのない記録でも、底に少しだけ水がある
  return {
    days, first, last,
    water: new Map([...effort].map(([id, v]) => [id, level(v)])),
    dayWater: new Map([...days].map(([key, list]) => [key, level(sum(list))])),
  };
}

/** その月で、最初に見せる日: 今日に記録があれば今日、なければ、その月で最後にやった日。今月で記録がまだなければ今日。ほかの月は null */
export function defaultDay(book: Book, month: number, today: Date): string | null {
  const isNow = month === monthIndex(today), key = dayKey(today);
  if (isNow && book.days.has(key)) return key;
  const start = monthStart(month), days = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  for (let d = isNow ? today.getDate() : days; d >= 1; d--) {
    const k = dayKey(new Date(start.getFullYear(), start.getMonth(), d));
    if (book.days.has(k)) return k;
  }
  return isNow ? key : null;
}

// ---------- 1回の中身 ----------

/** 日の題に出す、短い部位の名前 */
const SHORT: Record<Muscle, string> = {
  chest: '胸', delt_front: '肩', delt_side: '肩', delt_rear: '肩', lats: '背中', upper_back: '背中', erector: '背中', biceps: '二頭', triceps: '三頭', forearm: '前腕',
  abs: '腹', glutes: '脚', quads: '脚', hamstrings: '脚', calves: '脚',
};

/** 主に鍛えた部位（セットの多い順に3つまで）。「胸・肩・三頭」。部位の付いた種目がなければ空の文字 */
export function partsText(sets: readonly SetEntry[], partsByName: PartsByName): string {
  const counts = new Map<string, number>();
  for (const s of sets) {
    const primary = partsByName.get(s.ex)?.primary;
    if (primary) counts.set(SHORT[primary], (counts.get(SHORT[primary]) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name).join('・');
}

export interface ExerciseLines {
  ex: string;
  /** 同じ重さが続くセットを、1行にまとめたもの（「65kg × 8・7・6」） */
  lines: string[];
  /** 「RPE 7・7.5・8」、一部のセットだけなら「3セット目 RPE 8」。なければ null */
  rpe: string | null;
  notes: { text: string; at: string }[];
}

const loadText = (kg: number): string => (kg > 0 ? kgText(kg) : '自重');

/** 種目ごとに、重さと回数・RPE・メモをまとめる */
export function exerciseLines(sets: readonly SetEntry[]): ExerciseLines[] {
  return [...groupByExercise([...sets])].map(([ex, list]) => {
    const runs: { kg: number; reps: number[] }[] = [];
    for (const s of list) {
      const run = runs.at(-1);
      if (run && run.kg === s.kg) run.reps.push(s.reps); else runs.push({ kg: s.kg, reps: [s.reps] });
    }
    const rpes = list.map(s => rpeValue(s.rpe));
    const rated = rpes.flatMap((v, i) => (v === null ? [] : [{ v, i }]));
    const notes = new Map<string, number[]>();
    list.forEach((s, i) => {
      const text = String(s.note ?? '').trim();
      if (text) notes.set(text, [...(notes.get(text) ?? []), i + 1]);
    });
    return {
      ex,
      lines: runs.map(r => `${loadText(r.kg)} × ${r.reps.join('・')}`),
      rpe: !rated.length ? null
        : rated.length === list.length ? `RPE ${rated.map(r => r.v).join('・')}`
          : rated.map(r => `${r.i + 1}セット目 RPE ${r.v}`).join('、'),
      notes: [...notes].map(([text, at]) => ({ text, at: at.length === list.length && list.length > 1 ? '全セット' : `${at.join('・')}セット目` })),
    };
  });
}

/** 「3種目、9セット、合計 5,232kg、42分」。自重だけなら合計を書かない */
export function summaryText(list: readonly StoredWorkout[]): string {
  const sets = list.flatMap(w => w.sets), total = list.reduce((a, w) => a + volume(w), 0);
  const sec = list.reduce((a, w) => a + (w.durationSec ?? 0), 0);
  if (!sets.length) return 'セットの記録はありません';
  return [
    `${new Set(sets.map(s => s.ex)).size}種目`, `${sets.length}セット`,
    total > 0 ? `合計 ${Math.round(total).toLocaleString('ja-JP')}kg` : null, durationText(sec),
  ].filter(Boolean).join('、');
}

/** 消す前の確かめに出す中身: 種目とセット数 */
export function contentsText(w: StoredWorkout): string {
  const names = [...groupByExercise(w.sets).keys()];
  if (!names.length) return 'セットのない記録です。';
  return `${names.slice(0, 4).join('、')}${names.length > 4 ? `、ほか${names.length - 4}種目` : ''}（${w.sets.length}セット）`;
}

// ---------- 履歴 ----------

export interface MonthGroup { month: number; list: StoredWorkout[]; volume: number }

/** 新しい順の記録を、月ごとにまとめる（月も、中の記録も、新しい順） */
export function groupByMonth(workouts: readonly StoredWorkout[]): MonthGroup[] {
  const groups = new Map<number, MonthGroup>();
  const sorted = workouts.map(w => ({ w, t: new Date(w.date).getTime() })).filter(x => !Number.isNaN(x.t)).sort((a, b) => b.t - a.t);
  for (const { w, t } of sorted) {
    const month = monthIndex(new Date(t));
    let g = groups.get(month);
    if (!g) groups.set(month, g = { month, list: [], volume: 0 });
    g.list.push(w);
    g.volume += volume(w);
  }
  return [...groups.values()];
}
