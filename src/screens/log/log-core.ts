// 記録の画面の計算: 最初に出す値・前回の記録・メニューの進み・自己ベスト・休憩・種目の検索。
// React にも DOM にも触れないので、Node のテスト（tests/log-core.test.mjs）から使える
import { effortLevels } from '../../coach/effort.ts';
import { exerciseDays, mainWeight, round2 } from '../../coach/history.ts';
import { partOf } from '../../coach/parts.ts';
import { newRecord } from '../../coach/records.ts';
import type { Levels, MenuItem, MenuPart, NewRecord, PartsByName } from '../../coach/types.ts';
import type { ExerciseInfo } from '../../gym-rows.ts';
import { DEFAULT_PARTS, type Muscle } from '../../muscles.ts';
import { formatNumber } from '../../react/dial-core.ts';
import type { Draft, DraftSet, Rest } from '../../session.ts';
import { daysBetween, formatDaysAgo, groupByExercise, lastSession } from '../../stats.ts';
import { formatClock } from '../../timer-core.ts';
import type { SetEntry, Workout } from '../../types.ts';

/** ±で動かす、重さ（0 は自重）と回数 */
export interface Entry { kg: number; reps: number }

/** 記録がない種目の、最初の回数 */
const FIRST_REPS = 10;

// ---------- 文 ----------

export const kgLabel = (kg: number): string => (kg > 0 ? `${formatNumber(kg)}kg` : '自重');
/** 記録したセット（62.5kg × 8） */
export const setText = (s: Entry): string => `${kgLabel(s.kg)} × ${s.reps}`;
/** メニューの目安（50kg × 10回）。初めての種目の 0kg は「まだ決めていない」で、自重とは限らない */
export const itemText = (i: Pick<MenuItem, 'kg' | 'reps' | 'change'>): string =>
  (i.kg <= 0 && i.change === 'first' ? `はじめて・${i.reps}回` : `${setText(i)}回`);

/** 12月31日 木曜 */
export const dayText = (d: Date): string => `${d.getMonth() + 1}月${d.getDate()}日 ${'日月火水木金土'[d.getDay()]}曜`;
/** 12/24 */
export const dateText = (d: Date): string => `${d.getMonth() + 1}/${d.getDate()}`;
/** 12/24（7日前） */
export const whenText = (d: Date, now: Date): string => `${dateText(d)}（${formatDaysAgo(daysBetween(d, now))}）`;

/** 45分・1時間12分。測っていなければ null */
export function minutesText(sec: number | null): string | null {
  if (sec === null) return null;
  const all = Math.max(1, Math.floor(sec / 60)), h = Math.floor(all / 60), m = all % 60;
  return h ? `${h}時間${m ? `${m}分` : ''}` : `${m}分`;
}

/** きつさ（RPE）の意味 */
export function rpeText(rpe: number): string {
  if (rpe >= 10) return 'もう限界';
  if (rpe < 6) return 'まだ余裕があった';
  const left = Math.floor(10 - rpe);
  if (Number.isInteger(rpe)) return `あと${left}回できた`;
  return left ? `あと${left}〜${left + 1}回できた` : 'あと1回できたかも';
}

// ---------- 最初に出す値・前回の記録 ----------

/** 種目を選んだときの値: 入力中の前のセット → メニューの目安 → 前回の本番のセット（いちばん多く使った重さと、その最初の回数）→ 0kg */
export function firstEntry(p: { ex: string; sets: readonly DraftSet[]; plan: readonly MenuItem[]; workouts: readonly Workout[] }): Entry {
  const mine = p.sets.filter(s => s.ex === p.ex).pop() ?? p.plan.find(i => i.ex === p.ex);
  if (mine) return { kg: mine.kg, reps: mine.reps };
  return mainEntry(exerciseDays(p.workouts, p.ex).pop()?.working ?? []);
}

function mainEntry(working: readonly SetEntry[]): Entry {
  const kg = mainWeight(working);
  return { kg, reps: working.find(s => s.kg === kg)?.reps ?? FIRST_REPS };
}

export interface LastLine {
  /** 12/24（7日前） */
  when: string;
  /** その日の、この種目のセット数 */
  count: number;
  /** 続けて同じ重さのセットを、まとめて書いたもの（47.5kg × 10・9）。top は、重さが違うセットがあるときの、いちばん重いもの */
  groups: { text: string; top: boolean }[];
}

/** 前回の記録。なければ null。workouts は新しい順 */
export function lastLine(workouts: Workout[], ex: string, now: Date): LastLine | null {
  const last = lastSession(workouts, ex);
  if (!last) return null;
  const groups: { kg: number; reps: number[] }[] = [];
  for (const s of last.sets) {
    const g = groups[groups.length - 1];
    if (g && g.kg === s.kg) g.reps.push(s.reps);
    else groups.push({ kg: s.kg, reps: [s.reps] });
  }
  const heaviest = Math.max(...groups.map(g => g.kg)), differ = groups.some(g => g.kg !== heaviest);
  return {
    when: whenText(new Date(last.date), now), count: last.sets.length,
    groups: groups.map(g => ({ text: `${kgLabel(g.kg)} × ${g.reps.join('・')}`, top: differ && g.kg === heaviest })),
  };
}

// ---------- メニューの進み ----------

export interface Step {
  item: MenuItem;
  /** もうやったセット数 */
  done: number;
  /** 予定のセットが終わった */
  full: boolean;
}

export const countOf = (sets: readonly DraftSet[], ex: string): number => sets.filter(s => s.ex === ex).length;

export function stepsOf(d: Pick<Draft, 'plan' | 'sets'>): Step[] {
  return d.plan.map(item => {
    const done = countOf(d.sets, item.ex);
    return { item, done, full: done >= item.sets };
  });
}

/** 次にやる種目。今の種目のあとから探し、なければ飛ばした種目にもどる */
export function nextStep(steps: readonly Step[], ex: string | null): Step | null {
  const at = steps.findIndex(s => s.item.ex === ex);
  return [...steps.slice(at + 1), ...steps.slice(0, Math.max(0, at))].find(s => !s.full) ?? null;
}

// ---------- 自己ベスト・まとめ ----------

/** 自己ベストを更新したセットの id → その中身 */
export function recordsOf(workouts: readonly Workout[], sets: readonly DraftSet[]): Map<string, NewRecord> {
  const out = new Map<string, NewRecord>();
  sets.forEach((s, i) => {
    const r = newRecord(workouts, sets.slice(0, i), s);
    if (r) out.set(s.id, r);
  });
  return out;
}

/** 今日の自己ベスト（種目ごとに1つ。今日より前の記録と比べる。重さの更新を先に） */
export function gains(workouts: readonly Workout[], sets: readonly DraftSet[]): NewRecord[] {
  return [...groupByExercise([...sets]).values()].flatMap(list => {
    const found = list.map(s => newRecord(workouts, [], s)).filter(r => r !== null);
    const weight = found.filter(r => r.kind === 'weight');
    const best = (weight.length ? weight : found).sort((a, b) => (b.value - b.previous) - (a.value - a.previous))[0];
    return best ? [best] : [];
  });
}

export interface Totals { sets: number; reps: number; volume: number; exercises: { ex: string; sets: DraftSet[] }[] }

/** 今日の合計。種目は、やった順 */
export function totals(sets: readonly DraftSet[]): Totals {
  const byEx = new Map<string, DraftSet[]>();
  for (const s of sets) byEx.set(s.ex, [...(byEx.get(s.ex) ?? []), s]);
  return {
    sets: sets.length,
    reps: sets.reduce((a, s) => a + s.reps, 0),
    volume: round2(sets.reduce((a, s) => a + s.kg * s.reps, 0)),
    exercises: [...byEx].map(([ex, list]) => ({ ex, sets: list })),
  };
}

/** 今日の入力だけの、体の光り方（自重のセットは、ふだんの1セットと同じとみなす） */
export function bodyLevels(workouts: readonly Workout[], partsByName: PartsByName, sets: readonly DraftSet[], now: Date): Levels {
  return effortLevels([...workouts, { date: now.toISOString(), sets: [...sets] }], partsByName, now, new Date(now.getTime() + 1));
}

const BACK: readonly Muscle[] = ['lats', 'upper_back', 'erector', 'delt_rear', 'triceps', 'glutes', 'hamstrings', 'calves'];
/** よく光る部位が見えるのは、前か後ろか */
export function bodySide(levels: Levels): 'front' | 'back' {
  const entries = Object.entries(levels) as [Muscle, number][];
  const sum = (back: boolean): number => entries.reduce((a, [m, v]) => a + (BACK.includes(m) === back ? v : 0), 0);
  return sum(true) > sum(false) ? 'back' : 'front';
}

// ---------- 休憩 ----------

/** 休憩が終わったことを、これだけの間は出しておく */
export const OVER_MS = 10 * 60e3;

/** on は休憩中、over は休憩が終わったところ */
export function restPhase(rest: Rest | null, now: number): 'none' | 'on' | 'over' {
  if (!rest || now - rest.endsAt > OVER_MS) return 'none';
  return now < rest.endsAt ? 'on' : 'over';
}

/** 残りの割合（1 → 0）。水の高さ */
export function restLevel(rest: Rest, now: number): number {
  const total = rest.endsAt - rest.startedAt;
  return total > 0 ? Math.min(1, Math.max(0, (rest.endsAt - now) / total)) : 0;
}

/** 残りの秒数。100秒からは 分:秒（2:30）で、残り少なくなったら、秒を大きく出す */
export function countdownText(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return sec < 100 ? String(sec) : formatClock(sec * 1000);
}

// ---------- 種目を選ぶ ----------

export interface PickRow {
  id: string;
  name: string;
  /** 主の部位のまとまり。未設定なら null */
  part: MenuPart | null;
  /** 今日の入力のセット数 */
  today: number;
  /** 前回の、いちばん多く使った重さとその回数・セット数 */
  last: (Entry & { at: Date; sets: number }) | null;
}

/** 選べる種目: 今日やった種目 → 最近やった順 → まだの種目（登録の順）。workouts は新しい順 */
export function pickRows(p: { infos: readonly ExerciseInfo[]; workouts: Workout[]; sets: readonly DraftSet[] }): PickRow[] {
  const last = new Map<string, NonNullable<PickRow['last']>>();
  for (const w of p.workouts) for (const [ex, sets] of groupByExercise(w.sets)) {
    if (last.has(ex)) continue;
    const day = exerciseDays([w], ex)[0];
    if (day) last.set(ex, { ...mainEntry(day.working), at: new Date(w.date), sets: sets.length });
  }
  const rows = p.infos.map((e): PickRow => ({
    id: e.id, name: e.name, part: e.primary && partOf(e.primary), today: countOf(p.sets, e.name), last: last.get(e.name) ?? null,
  }));
  const time = (r: PickRow): number => r.last?.at.getTime() ?? 0;
  return rows.sort((a, b) => Number(b.today > 0) - Number(a.today > 0) || time(b) - time(a));
}

/** 検索のために、書き方の違い（ひらがな・半角・大文字・長音）をそろえる */
const plain = (s: string): string => s.normalize('NFKC').toLowerCase()
  .replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60))
  .replace(/[ー・\-]/g, '');

/** 名前に、打った言葉（空白で区切る）が全部入っている種目 */
export function findExercises<T extends { name: string }>(rows: readonly T[], query: string): T[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return rows.filter(r => { const name = plain(r.name); return words.every(w => name.includes(w)); });
}

/** 標準の種目（部位が最初から入る）のうち、まだ登録していない名前 */
export function suggestNames(query: string, have: readonly string[]): string[] {
  return findExercises(Object.keys(DEFAULT_PARTS).filter(name => !have.includes(name)).map(name => ({ name })), query).map(r => r.name);
}
