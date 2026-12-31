// 今日の画面のひとこと。記録から、上の小さい行（理由）と、見出し（すすめ）を1つずつ出す。DOM にも通信にも触れない純粋な関数。
// すすめる部位は、おまかせのメニュー（menu.ts）と同じ選び方（parts.ts）。診断のように言い切らず、やっていない日を責めない
import type { ExerciseInfo } from '../gym-rows.ts';
import { dayKey, daysBetween, periodStart } from '../stats.ts';
import type { Workout } from '../types.ts';
import { pastWorkouts, type Dated } from './common.ts';
import { MENU_PARTS, PART_LABEL, mainParts, partOf, partStatuses, pickPart, type PartStatus } from './parts.ts';
import type { MenuPart, MuscleRecovery, PartsByName, PlateauResult } from './types.ts';

export interface CoachMessage { eyebrow: string; headline: string; part: MenuPart | null }

// しきい値。目安で、根拠のある値ではない
/** この日数以上あいた部位は、あいた日数を先に言う */
const LONG_GAP_DAYS = 6;
/** 前の記録からこの日数以上たっていたら、部位の日数ではなく、軽めから戻すことを言う（重さの目安も、このあたりから軽くなる） */
const COMEBACK_DAYS = 15;

export interface MessageInput {
  workouts: readonly Workout[];
  partsByName: PartsByName;
  recovery: readonly MuscleRecovery[];
  plateaus: readonly PlateauResult[];
  weeklyGoal: number;
  now: Date;
  /** 登録してある種目。渡すと、消した種目しかない部位をすすめない（partsByName には、消した種目も入っている） */
  exercises?: readonly ExerciseInfo[];
}

export function coachMessage(p: MessageInput): CoachMessage {
  const { partsByName, now } = p;
  const past = pastWorkouts(p.workouts, now).filter(x => x.w.sets.length);
  const last = past.at(-1);
  if (!last) return { eyebrow: '記録はまだありません。', headline: '最初の1セットを記録しましょう', part: null };
  if (daysBetween(last.at, now) === 0) return { eyebrow: doneToday(past, partsByName, now), headline: 'おつかれさまでした', part: null };

  const names = p.exercises?.map(e => e.name) ?? [...partsByName.keys()];
  const pick = pickPart(partStatuses(p.workouts, partsByName, p.recovery, now), mainParts(names.flatMap(n => partsByName.get(n)?.primary ?? [])));
  if (!pick) return { eyebrow: '部位が分かると、次にやる所を出せます。', headline: '種目に部位を付けましょう', part: null };
  if (!pick.rested) return { eyebrow: `どこも回復中です。${PART_LABEL[pick.id]}はあと${pick.hoursLeft}時間。`, headline: '今日は休むか、軽めに', part: null };
  return { eyebrow: whyToday(p, past, daysBetween(last.at, now), pick), headline: `今日は${PART_LABEL[pick.id]}がおすすめ`, part: pick.id };
}

/** 今日やったこと。部位は2つまで（セットの多い順）。3つ以上や、部位のない種目があるときは、全部のセット数だけ */
function doneToday(past: readonly Dated[], partsByName: PartsByName, now: Date): string {
  const sets = past.filter(x => dayKey(x.at) === dayKey(now)).flatMap(x => x.w.sets);
  const counts = new Map<MenuPart, number>();
  for (const s of sets) {
    const primary = partsByName.get(s.ex)?.primary;
    if (primary) counts.set(partOf(primary), (counts.get(partOf(primary)) ?? 0) + 1);
  }
  const parts = MENU_PARTS.filter(x => counts.has(x.id)).sort((a, b) => (counts.get(b.id) as number) - (counts.get(a.id) as number));
  const known = [...counts.values()].reduce((a, b) => a + b, 0);
  return known === sets.length && parts.length <= 2 ? `今日は${parts.map(x => x.label).join('と')}を${sets.length}セット` : `今日は全部で${sets.length}セット`;
}

function whyToday(p: MessageInput, past: readonly Dated[], since: number, pick: PartStatus): string {
  const label = PART_LABEL[pick.id];
  if (since >= COMEBACK_DAYS) return `前の記録から${since}日。軽めから戻しましょう。`;
  if (pick.days !== null && pick.days >= LONG_GAP_DAYS) return `${label}が${pick.days}日あいています。`;

  const thisWeek = new Set(past.filter(x => x.at >= periodStart('week', p.now)).map(x => dayKey(x.at))).size;
  if (thisWeek >= 1 && p.weeklyGoal - thisWeek === 1) return `今週はあと1日で、目標の${p.weeklyGoal}日です。`;

  const listed = p.exercises && new Set(p.exercises.map(e => e.name)); // 消した種目のことは言わない
  const flat = p.plateaus.find(x => {
    const primary = p.partsByName.get(x.exercise)?.primary;
    return x.status === 'plateau' && primary && partOf(primary) === pick.id && (!listed || listed.has(x.exercise));
  });
  if (flat) return `${flat.exercise}: ${flat.headline ?? `直近${flat.sessions}回は横ばいです`}`;
  return pick.days === null ? `${label}は、まだ記録がありません。` : `${label}は${pick.days}日あいています。`;
}
