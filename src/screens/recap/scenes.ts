// ふり返りの筋書き。どの場面を、どの順に見せるか。体をどこから写し、水をどこまで満たすか。文もここで作る。
// DOM にも React にも触れない（数字は src/coach/recap.ts が計算したものを、そのまま使う）
import { STILL } from '../../avatar/still/data.ts';
import { dayKey } from '../../clock.ts';
import { pastWorkouts, kgText } from '../../coach/common.ts';
import { effortLevels } from '../../coach/effort.ts';
import { loadTimeline, recap, type LoadFrame, type Recap } from '../../coach/recap.ts';
import type { Levels, PartsByName } from '../../coach/types.ts';
import { MUSCLE_LABEL, type Muscle } from '../../muscles.ts';
import { addDays, daysBetween } from '../../stats.ts';
import type { Workout } from '../../types.ts';

// ---------- 期間 ----------

export type Period = 'month' | 'year';

/** その月・年の、次の期間の最初の日 */
export const periodEnd = (period: Period, start: Date): Date =>
  (period === 'month' ? new Date(start.getFullYear(), start.getMonth() + 1, 1) : new Date(start.getFullYear() + 1, 0, 1));

/** 「12月」「2026年」 */
export const periodName = (period: Period, start: Date): string => (period === 'month' ? `${start.getMonth() + 1}月` : `${start.getFullYear()}年`);

/** 年末年始（12月15日〜1月31日）に見せる、年のふり返り。その年の1月1日を返す。その年の記録がなければ null */
export function yearEndRecap(workouts: readonly Workout[], now: Date): Date | null {
  const m = now.getMonth(), year = m === 0 ? now.getFullYear() - 1 : now.getFullYear();
  if (m !== 0 && !(m === 11 && now.getDate() >= 15)) return null;
  const from = new Date(year, 0, 1), to = new Date(year + 1, 0, 1);
  return pastWorkouts(workouts, now).some(({ at }) => at >= from && at < to) ? from : null;
}

/** 'YYYY-MM-DD' を、その日の0時に。読めなければ null */
function parseDay(text: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

const dayText = (d: Date): string => `${d.getMonth() + 1}月${d.getDate()}日`;

// ---------- 場面 ----------

export type SceneKind = 'cover' | 'days' | 'weight' | 'reps' | 'growth' | 'most' | 'muscle' | 'replay';
export type Side = 'front' | 'back';

/** 体の写し方と、水の高さ */
export interface Shot {
  /** 体の枠の高さ（安全な余白を除いた、画面の高さを1とする） */
  size: number;
  /** 体の中の、見せたい所（体の枠 600×1380 の中の点） */
  at: readonly [x: number, y: number];
  /** それを置く所（画面の幅と、安全な余白を除いた高さを1とする） */
  to: readonly [x: number, y: number];
  /** 水の高さ。0 で底、1 でいっぱい。マイナスは、水面も見えない */
  water: number;
  /** 字の後ろの、下の暗がりの濃さ 0〜1 */
  shade: number;
}

/** 種目ごとの伸び（1つずつ見せる） */
export interface Growth { name: string; /** 「+40」「+2.5」 */ number: string; from: string; to: string; on: string; side: Side; levels: Levels; primary: Muscle | null; shot: Shot }

export interface Story {
  period: Period;
  name: string;
  recap: Recap;
  scenes: readonly SceneKind[];
  /** この期間の記録の、最初の日と最後の日（途中なら今日） */
  spanText: string;
  daysNotes: string[];
  /** トレーニングした日ごとの曜日（0 = 月曜。古い順） */
  weekdays: number[];
  weight: { number: number; decimals: number; unit: string; notes: string[] };
  repsNotes: string[];
  growth: Growth[];
  most: { name: string; sets: number; side: Side; levels: Levels; shot: Shot } | null;
  muscles: { id: Muscle; label: string; percent: number }[];
  muscleLevels: Levels;
  replay: { frames: LoadFrame[]; first: Date; last: Date; final: Levels; week: number[] };
}

/** 部位が見える向き */
const BACK: readonly Muscle[] = ['delt_rear', 'lats', 'upper_back', 'triceps', 'glutes', 'hamstrings', 'calves'];
export const sideOf = (m: Muscle): Side => (BACK.includes(m) ? 'back' : 'front');

/** 引き出し線の先（体の枠の中の点。画面の左に見える側）。その向きから見えない部位は null */
export function spotOf(m: Muscle, side = sideOf(m)): readonly [number, number] | null {
  const spot = STILL[side].muscles[m]?.left;
  return spot ? [spot[0] ?? 300, spot[1] ?? 420] : null;
}

/** 部位に寄った写し方。部位の分からない種目は、胸のあたり */
const closeUp = (m: Muscle | null): Shot => ({ size: 1.42, at: [300, (m && spotOf(m)?.[1]) ?? 420], to: [.5, .3], water: -.05, shade: 1 });

/** 頭のてっぺん（体の枠の中） */
const HEAD: readonly [number, number] = [300, 48];
export const SHOTS: Record<Exclude<SceneKind, 'growth' | 'most'>, Shot> = {
  cover: { size: 1.3, at: HEAD, to: [.5, .325], water: .16, shade: .8 },
  days: { size: .8, at: HEAD, to: [.5, .53], water: .3, shade: 0 },
  weight: { size: 1, at: HEAD, to: [.5, .56], water: 1.02, shade: 0 },
  reps: { size: 1, at: HEAD, to: [.5, .56], water: 1.02, shade: 0 },
  muscle: { size: .86, at: HEAD, to: [.5, .07], water: -.05, shade: .9 },
  replay: { size: .62, at: HEAD, to: [.5, .205], water: -.02, shade: .62 },
};
/** 年の表紙は、数字が2段なので、体を少し下げる */
export const YEAR_COVER: Shot = { ...SHOTS.cover, size: 1.24, to: [.5, .415] };

/** 種目の部位の光り方: 主を1、補助を弱く */
function liftLevels(name: string, partsByName: PartsByName): { levels: Levels; primary: Muscle | null } {
  const parts = partsByName.get(name), levels: Levels = {};
  for (const m of parts?.secondary ?? []) levels[m] = .42;
  if (parts?.primary) levels[parts.primary] = 1;
  return { levels, primary: parts?.primary ?? null };
}

// ---------- 文 ----------

const WEEKDAYS = ['日曜', '月曜', '火曜', '水曜', '木曜', '金曜', '土曜'] as const;
const int = (v: number): string => Math.round(v).toLocaleString('ja-JP');

/** 前の期間との比べ。多いときと同じときだけ言う（少ないときに、わざわざ言わない） */
function moreThanBefore(r: Recap, current: boolean): string | null {
  if (!r.prev?.days) return null;
  const before = `${r.kind === 'month' ? '先月' : '去年'}${current ? 'の同じころまで' : ''}`, diff = r.days - r.prev.days;
  return diff > 0 ? `${before}より${diff}日多い` : diff === 0 ? `${before}と同じ日数` : null;
}

/** お風呂1杯の水（L）。水1Lは1kgなので、重さを水の量に言い換えられる */
const BATH = 200;

function weightOf(r: Recap): Story['weight'] {
  const kg = r.volume;
  const baths = kg / BATH;
  const water = baths >= 1 ? `お風呂（${BATH}L）${baths < 10 ? Math.round(baths * 10) / 10 : int(baths)}杯分の水と同じ重さ` : `水なら${int(kg)}リットル`;
  const notes = [water, `${int(r.sets)}セット、${int(r.reps)}レップ`];
  if (kg < 1000) return { number: Math.round(kg), decimals: 0, unit: 'kg', notes };
  const t = kg / 1000;
  return t < 100 ? { number: Math.round(t * 10) / 10, decimals: 1, unit: 't', notes } : { number: Math.round(t), decimals: 0, unit: 't', notes };
}

function daysNotesOf(r: Recap, current: boolean): string[] {
  const notes: string[] = [];
  const more = moreThanBefore(r, current);
  if (more) notes.push(more);
  if (r.streakWeeks >= 2) notes.push(`いちばん長く続いたのは${r.streakWeeks}週`);
  if (r.busiestWeekday !== null && r.days >= 3) notes.push(`いちばん多いのは${WEEKDAYS[r.busiestWeekday]}`);
  return notes.slice(0, 2);
}

/** 全部がともる場面の濃さ: 一度でも鍛えた部位は、はっきり光らせる（多い部位ほど強く） */
export function bright(levels: Levels): Levels {
  const list = Object.entries(levels) as [Muscle, number][], max = Math.max(0, ...list.map(([, v]) => v));
  return Object.fromEntries(list.filter(([, v]) => v > 0).map(([m, v]) => [m, .6 + .4 * v / max])) as Levels;
}

/** start（YYYY-MM-DD）を含む月・年の筋書き。その期間に記録がなければ null */
export function makeStory(workouts: readonly Workout[], partsByName: PartsByName, period: Period, start: string, now: Date): Story | null {
  const day = parseDay(start);
  if (!day) return null;
  const r = recap(workouts, partsByName, period, day, now);
  const past = pastWorkouts(workouts, now), inside = past.filter(({ at }) => at >= r.start && at < r.end);
  const oldest = past[0], opening = inside[0];
  if (!r.days || !oldest || !opening) return null;
  const current = r.end < periodEnd(period, r.start) || dayKey(addDays(r.end, -1)) === dayKey(now);

  const growth = r.records.map((g): Growth => {
    const { levels, primary } = liftLevels(g.name, partsByName);
    return {
      name: g.name, number: `+${g.gain}`, from: kgText(g.from), to: kgText(g.to), on: dayText(g.date),
      side: primary ? sideOf(primary) : 'front', levels, primary, shot: closeUp(primary),
    };
  });
  const top = r.topExercises[0];
  const most = top ? (() => {
    const { levels, primary } = liftLevels(top.name, partsByName);
    return { name: top.name, sets: top.sets, side: primary ? sideOf(primary) : 'front' as Side, levels, shot: closeUp(primary) };
  })() : null;
  const max = r.muscles[0]?.share ?? 0;

  const scenes: SceneKind[] = ['cover', 'days'];
  if (r.sets) scenes.push(r.volume > 0 ? 'weight' : 'reps');
  if (growth.length) scenes.push('growth'); else if (most) scenes.push('most');
  if (r.muscles.length) scenes.push('muscle');
  scenes.push('replay');

  const first = new Date(oldest.at.getFullYear(), oldest.at.getMonth(), oldest.at.getDate()), last = addDays(r.end, -1);
  const frames = loadTimeline(workouts, partsByName, first, r.end);
  return {
    period, name: periodName(period, r.start), recap: r, scenes,
    spanText: `${dayText(opening.at)}から${current ? '今日' : dayText(last)}まで`,
    daysNotes: daysNotesOf(r, current),
    weekdays: [...new Map(inside.map(({ at }) => [dayKey(at), (at.getDay() + 6) % 7])).values()],
    weight: weightOf(r),
    repsNotes: [`${int(r.sets)}セット。すべて自重`],
    growth, most,
    muscles: r.muscles.map(m => ({ id: m.muscle, label: MUSCLE_LABEL[m.muscle], percent: Math.round(m.share * 100) })),
    muscleLevels: Object.fromEntries(r.muscles.map(m => [m.muscle, max > 0 ? m.share / max : 0])),
    replay: { frames, first, last, final: bright(effortLevels(workouts, partsByName, first, r.end)), week: weekHeights(frames) },
  };
}

/** 早送りの下に出す、週ごとの量（0〜1）。休んだ週は 0 */
export function weekHeights(frames: readonly LoadFrame[]): number[] {
  const made = frames.map((f, i) => ({ volume: f.volume - (frames[i - 1]?.volume ?? 0), days: f.days - (frames[i - 1]?.days ?? 0) }));
  const max = Math.max(0, ...made.map(w => w.volume));
  return made.map(w => (w.days <= 0 ? 0 : max > 0 ? Math.max(.12, (w.volume / max) ** .8) : .5));
}

/** 早送りの長さ（ミリ秒）。短い記録はゆっくり、長い記録は速く */
export const replayMs = (weeks: number): number => Math.round(Math.min(13000, Math.max(2400, 2200 + weeks * 330)));

/** 時間（0〜1）から、進み具合（0〜1）へ。初めと終わりはゆっくり、間は速く */
export const pace = (t: number): number => t - .55 * Math.sin(2 * Math.PI * t) / (2 * Math.PI);
/** pace の逆（なぞった所から、続きを進めるため） */
export function paceBack(p: number): number {
  let a = 0, b = 1;
  for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (pace(m) < p) a = m; else b = m; }
  return (a + b) / 2;
}

/** 早送りの間に、体を何回見せる向きを変えるか（前で始まって、前で終わる） */
export function replaySide(progress: number, ms: number): Side {
  const turns = Math.max(1, Math.floor(ms / 2600)) | 1; // 1・3・5
  return Math.min(turns - 1, Math.floor(progress * turns)) % 2 ? 'back' : 'front';
}

/** しめくくりの1行と、体の後ろの数字の進む先。次の月・年が近いときだけ、その名前を入れる */
export function closing(story: Pick<Story, 'period' | 'recap'>, now: Date): { text: string; next: { text: string; unit: string; year: number | null; order: number } | null } {
  const next = periodEnd(story.period, story.recap.start), ahead = daysBetween(now, next), y = next.getFullYear(), m = next.getMonth();
  if (ahead > 16 || ahead < -31) return { text: '続きは、これから。', next: null };
  const order = y * 12 + m;
  return {
    text: `${periodName(story.period, next)}も、この続きから。`,
    next: story.period === 'year' ? { text: String(y), unit: '', year: null, order } : { text: String(m + 1), unit: '月', year: y, order },
  };
}
