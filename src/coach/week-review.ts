// 週の講評に使う数（weekFacts）と、Claude の講評が届いていないときに出す文（localReview）。
// アプリの外（maney-app の MCP サーバー。UTC で動く）にも写して使う。画面・保存・今の時刻に触れず、日時は引数で受け取る。
// ここから読み込んでよいのは src/coach/・src/stats.ts・src/load.ts・src/muscles.ts・src/types.ts だけ（tests/coach-week-review.test.mjs が見ている）。
// 日付は、動いている機械の時刻帯で数える。UTC のサーバーでは、日本時間にずらした日時を渡す
import { MUSCLE_LABEL, type Muscle } from '../muscles.ts';
import { addDays, periodStart, summarizeRange } from '../stats.ts';
import type { Workout } from '../types.ts';
import { datedWorkouts, kgText, volumeText, weightGains, type Dated } from './common.ts';
import { MENU_PARTS, PART_LABEL, RECENT_DAYS, isSideMuscle, mainParts, partOf, partStatuses, pickPart } from './parts.ts';
import type { MenuPart, MuscleSets, PartsByName, PlateauResult } from './types.ts';
import { weeklySets } from './weekly-sets.ts';

export interface WeekFacts {
  /** 週の始まり（月曜の0時） */
  weekStart: Date;
  days: number;
  sets: number;
  /** 重さ×回数の合計（kg） */
  volume: number;
  /** 前の週 */
  prev: { days: number; sets: number; volume: number };
  /** この週に最高の重さが上がった種目（上がり幅の大きい順） */
  records: { name: string; kg: number; gain: number }[];
  /** 部位ごとのセット数（主1・補助0.5。全部の部位） */
  muscles: MuscleSets[];
  /** 大きな部位ごとの、主に鍛えたセット数（多い順。0 は入らない） */
  parts: { part: MenuPart; sets: number }[];
  /** 直近90日に主に鍛えていて、この週は補助でも使わなかった部位 */
  missed: Muscle[];
  /** 横ばいの種目（この週にやったものを先に） */
  plateaus: string[];
  /** ふだんやっている中で、週の終わりまでに7日以上あいた部位。いちばん長いもの1つ */
  gap: { part: MenuPart; days: number } | null;
}

const GAP_DAYS = 7;
/** 合計の重さがこれ以上増えたら、文に書く（%） */
const VOLUME_UP_PCT = 5;
/** 週のセット数がこれ以下の部位は、来週増やす候補にする */
const FEW_SETS = 3;

/** weekStart を含む週（月曜から）の数 */
export function weekFacts(p: { workouts: readonly Workout[]; partsByName: PartsByName; weekStart: Date; plateaus: readonly PlateauResult[] }): WeekFacts {
  const { workouts, partsByName } = p;
  const start = periodStart('week', p.weekStart), end = addDays(start, 7), sunday = addDays(start, 6);
  const sum = (from: Date, to: Date): WeekFacts['prev'] => {
    const s = summarizeRange([...workouts], from, to);
    return { days: s.days, sets: s.totalSets, volume: s.totalWeight };
  };
  const trained = (list: readonly Dated[]): Muscle[] => list.flatMap(x => x.w.sets).flatMap(s => partsByName.get(s.ex)?.primary ?? []);
  const week = datedWorkouts(workouts, end, start);
  const recent = datedWorkouts(workouts, end, addDays(end, -RECENT_DAYS)), usual = new Set(trained(recent));
  const muscles = weeklySets(workouts, partsByName, sunday);
  const counts = new Map<MenuPart, number>();
  for (const m of trained(week)) counts.set(partOf(m), (counts.get(partOf(m)) ?? 0) + 1);

  // 7日以上あいていれば、目安の時間はどの部位も過ぎている。回復は見ない
  const waiting = pickPart(partStatuses(workouts, partsByName, [], sunday), mainParts(recent.flatMap(x => x.w.sets.map(s => s.ex)), partsByName));
  const done = new Set(week.flatMap(x => x.w.sets.map(s => s.ex)));
  const flat = p.plateaus.filter(x => x.status === 'plateau').map(x => x.exercise);
  return {
    weekStart: start,
    ...sum(start, end),
    prev: sum(addDays(start, -7), start),
    records: weightGains(workouts, start, end).map(g => ({ name: g.name, kg: g.to, gain: g.gain })),
    muscles,
    parts: MENU_PARTS.filter(x => counts.has(x.id)).map(x => ({ part: x.id, sets: counts.get(x.id) as number })).sort((a, b) => b.sets - a.sets),
    missed: muscles.filter(m => usual.has(m.muscle) && m.sets === 0).map(m => m.muscle),
    plateaus: [...flat.filter(n => done.has(n)), ...flat.filter(n => !done.has(n))],
    gap: waiting && waiting.days !== null && waiting.days >= GAP_DAYS ? { part: waiting.id, days: waiting.days } : null,
  };
}

/** 読むとき: now = その週のうちに（日曜の夜など）、later = 次の週に入ってから */
export type ReviewReading = 'now' | 'later';
const WORDS: Record<ReviewReading, { cur: string; prev: string; next: string }> = {
  now: { cur: '今週', prev: '先週', next: '来週' },
  later: { cur: '先週', prev: 'その前の週', next: '今週' },
};
type Words = typeof WORDS[ReviewReading];

/** 数から作る、2〜4文の講評。減ったことは責めず、できたことと、次の週の始め方を書く */
export function localReview(f: WeekFacts, weeklyGoal: number, reading: ReviewReading = 'now'): string {
  const w = WORDS[reading];
  if (!f.sets) return restWeek(f, w);
  const total = f.volume > 0 ? `、合計${volumeText(f.volume)}` : '';
  return `${w.cur}は${f.days}日・${f.sets}セット${total}でした。${pace(f, weeklyGoal, w)}${highlight(f, w)}${nextWeek(f, weeklyGoal, w)}`;
}

function restWeek(f: WeekFacts, w: Words): string {
  const easy = f.prev.days ? '休む週があっても大丈夫です。' : '';
  const start = f.gap ? `${w.next}は${PART_LABEL[f.gap.part]}から、軽めに始めるのがおすすめです。` : `${w.next}は、1日からで十分です。`;
  return `${w.cur}は記録のない週でした。${easy}${start}`;
}

/** 目標と、前の週との比べ。減っただけのときは、何も書かない */
function pace(f: WeekFacts, goal: number, w: Words): string {
  const more = f.prev.days ? f.days - f.prev.days : 0;
  if (goal >= 1 && f.days >= goal) {
    const lead = more > 0 ? `${w.prev}より${more}日多く、` : f.prev.days >= goal ? `${w.prev}に続いて、` : '';
    return `${lead}目標の${goal}日に届いています。`;
  }
  if (more > 0) return `${w.prev}より${more}日多くできました。`;
  return f.prev.sets && f.sets > f.prev.sets ? `${w.prev}より${f.sets - f.prev.sets}セット多めです。` : '';
}

/** この週の目立つこと: 更新 → 横ばい → 合計の重さ → いちばん多かった部位 */
function highlight(f: WeekFacts, w: Words): string {
  const [a, b] = f.records;
  if (a && b && f.records.length > 2) return `${a.name}の${kgText(a.kg)}など、${f.records.length}種目で重さを更新。`;
  if (a && b) return `${a.name}は${kgText(a.kg)}、${b.name}は${kgText(b.kg)}に更新。`;
  if (a) return `${a.name}は${kgText(a.kg)}に更新。`;
  if (f.plateaus[0]) return `${f.plateaus[0]}は、直近8回が横ばいです。`;
  const up = f.prev.volume > 0 ? Math.round((f.volume / f.prev.volume - 1) * 100) : 0;
  if (up >= VOLUME_UP_PCT) return `合計の重さは、${w.prev}より${up}%多めです。`;
  const top = f.parts[0];
  // カーフレイズだけの週など。「いちばん多かったのは脚」のすぐあとに「脚が12日あいている」と言わない（日数は、ついでの種目だけの日を数えない）
  if (top?.part === f.gap?.part) return '';
  return top ? `いちばん多かったのは${PART_LABEL[top.part]}の${top.sets}セット。` : '';
}

/** 次の週の始め方: あいた部位 → この週になかった部位 → 少なかった部位 → 目標 → 続ける */
function nextWeek(f: WeekFacts, goal: number, w: Words): string {
  if (f.gap) return `${PART_LABEL[f.gap.part]}が${f.gap.days}日あいているので、${w.next}は${PART_LABEL[f.gap.part]}から始めるのがおすすめです。`;
  const missed = f.missed.find(m => !isSideMuscle(m)) ?? f.missed[0];
  if (missed) return `${w.next}は、${w.cur}なかった${MUSCLE_LABEL[missed]}も入れてみましょう。`;
  const least = f.parts.length > 1 ? f.parts.at(-1) : undefined;
  if (least && least.sets <= FEW_SETS) return `${w.next}は、${least.sets}セットだった${PART_LABEL[least.part]}を少し増やすのもよさそうです。`;
  if (goal > f.days) return `${w.next}は${Math.min(goal, f.days + 1)}日をめざしましょう。`;
  // 同じ事実が続いても、同じ文が続かないように、週ごとに替える
  const closings = [`この調子で、${w.next}も${f.days}日続けましょう。`, `${w.next}も、同じくらいの量で大丈夫です。`, `${w.next}は、好きな種目を1セット増やすのもよさそうです。`];
  const week = Math.round(Date.UTC(f.weekStart.getFullYear(), f.weekStart.getMonth(), f.weekStart.getDate()) / (7 * 86400000));
  return closings[week % closings.length] as string;
}
