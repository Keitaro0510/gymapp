// 部位の分け方（胸・背中・脚・肩・腕・腹）と、「次にやるとよい部位」の選び方。メニュー・今日のひとこと・週の講評が同じものを使い、すすめる部位が食い違わないようにする。
// DOM にも通信にも触れない純粋な関数
import type { Muscle } from '../muscles.ts';
import { dayKey, daysBetween } from '../stats.ts';
import type { Workout } from '../types.ts';
import { pastWorkouts, type Dated } from './common.ts';
import type { MenuPart, MuscleRecovery, PartsByName } from './types.ts';
import { weeklySets } from './weekly-sets.ts';

export const MENU_PARTS: readonly { id: MenuPart; label: string; muscles: readonly Muscle[] }[] = [
  { id: 'chest', label: '胸', muscles: ['chest'] },
  { id: 'back', label: '背中', muscles: ['lats', 'upper_back', 'erector'] },
  { id: 'legs', label: '脚', muscles: ['quads', 'hamstrings', 'glutes', 'calves'] },
  { id: 'shoulders', label: '肩', muscles: ['delt_front', 'delt_side', 'delt_rear'] },
  { id: 'arms', label: '腕', muscles: ['biceps', 'triceps', 'forearm'] },
  { id: 'abs', label: '腹', muscles: ['abs'] },
];
export const PART_LABEL = Object.fromEntries(MENU_PARTS.map(p => [p.id, p.label])) as Record<MenuPart, string>;

/** 別の日のついでにやることが多い、小さい部位。カーフレイズだけの日を「脚をやった日」に数えない・腹だけの日をすすめない、のために分ける */
const SIDE_MUSCLES: readonly Muscle[] = ['calves', 'forearm', 'abs', 'erector'];
export const isSideMuscle = (m: Muscle): boolean => SIDE_MUSCLES.includes(m);
/** ついでの種目か。デッドリフトは、主が脊柱起立筋でも、その日の主役（背中の日に数える） */
const isSideLift = (ex: string, primary: Muscle): boolean => isSideMuscle(primary) && !(primary === 'erector' && ex.normalize('NFKC').includes('デッドリフト'));
/** 部位が休めたか・今週どれだけやったかを見るときに、数えない部位。脚の日のデッドリフトやルーマニアンデッドリフトで腰を使っても、背中の日のすすめ方は変えない */
const NOT_COUNTED: readonly Muscle[] = ['erector'];

// 部位の選び方のしきい値。目安で、根拠のある値ではない
/** 直近この日数に1回もやっていない部位・種目は、「ふだんやっていない」とみなす */
export const RECENT_DAYS = 90;
/** 目安の時間まで、あとこれだけなら過ぎたとみなす（時間）。2日おきに通う人が、前の回より少し早い時刻に開いただけで「どこも回復中」にならないように */
const NEARLY_HOURS = 6;
/** 記録がこの日数たまったら、続けている人とみなす。ふだんやっていない部位を、毎回すすめない */
const SETTLED_DAYS = 12;

/** すすめてよい筋肉（目安の時間を過ぎたか、もうすぐ過ぎる。記録がないものも） */
export const isRested = (r: MuscleRecovery | undefined): boolean => !r || r.hoursLeft <= NEARLY_HOURS;

export function partOf(muscle: Muscle): MenuPart {
  return (MENU_PARTS.find(p => p.muscles.includes(muscle)) as { id: MenuPart }).id;
}

export interface PartStatus {
  id: MenuPart;
  /** 部位の全部の筋肉が、すすめてよい（isRested） */
  rested: boolean;
  /** 全部の筋肉が目安の時間を過ぎるまでの残り（時間） */
  hoursLeft: number;
  /** 最後に主の部位として鍛えた日からの日数。記録がなければ null */
  days: number | null;
  /** 直近7日のセット数（部位の中で、いちばん多い筋肉。脊柱起立筋は、ふつう数えない） */
  weekSets: number;
  /** すすめる順の段。小さいほど先 */
  rank: number;
}

/** 記録がたまっていて、続けている人とみなせるか */
export function isSettled(past: readonly Dated[]): boolean {
  return new Set(past.map(x => dayKey(x.at))).size >= SETTLED_DAYS;
}

/** 部位ごとの今の様子（MENU_PARTS の順） */
export function partStatuses(workouts: readonly Workout[], partsByName: PartsByName, recovery: readonly MuscleRecovery[], now: Date): PartStatus[] {
  const past = pastWorkouts(workouts, now);
  const lastAt = new Map<Muscle, Date>(), mainAt = new Map<MenuPart, Date>(); // 古い順に見るので、最後に残るのがいちばん新しい
  for (const { at, w } of past) for (const s of w.sets) {
    const primary = partsByName.get(s.ex)?.primary;
    if (!primary) continue;
    lastAt.set(primary, at);
    if (!isSideLift(s.ex, primary)) mainAt.set(partOf(primary), at);
  }
  const settled = isSettled(past);
  const byMuscle = new Map(recovery.map(r => [r.muscle, r]));
  const week = new Map(weeklySets(workouts, partsByName, now).map(m => [m.muscle, m.sets]));

  return MENU_PARTS.map(({ id, muscles }) => {
    const last = mainAt.get(id) ?? muscles.reduce<Date | null>((a, m) => {
      const at = lastAt.get(m);
      return at && (!a || at > a) ? at : a;
    }, null);
    const days = last ? daysBetween(last, now) : null;
    const used = days !== null && days <= RECENT_DAYS;
    // 背中の記録が、主が脊柱起立筋の種目だけの人（背中の種目がデッドリフトだけ、など）には、脊柱起立筋も数える
    const counted = muscles.filter(m => !NOT_COUNTED.includes(m) || (lastAt.has(m) && muscles.every(x => x === m || !lastAt.has(x))));
    return {
      id,
      rested: counted.every(m => isRested(byMuscle.get(m))),
      hoursLeft: Math.max(0, ...counted.map(m => byMuscle.get(m)?.hoursLeft ?? 0)),
      days,
      weekSets: Math.max(...counted.map(m => week.get(m) ?? 0)),
      // 始めたばかりの人には、まだの部位を先に。続けている人には、ふだんやっている部位を先に
      rank: used === settled ? 0 : 1,
    };
  });
}

/**
 * 次にやるとよい部位。目安の時間を過ぎた中で、いちばん長くあいたもの（同じなら、週のセット数が少ないほう）。どこも回復中なら、いちばん早く明けるもの。
 * mains は主役にできる部位（種目が登録されている部位）。なければ null
 */
export function pickPart(statuses: readonly PartStatus[], mains: ReadonlySet<MenuPart>): PartStatus | null {
  const list = statuses.filter(p => mains.has(p.id));
  const rested = list.filter(p => p.rested);
  const waiting = (p: PartStatus): number => p.days ?? Number.MAX_SAFE_INTEGER;
  const byNeed = (a: PartStatus, b: PartStatus): number => a.rank - b.rank || waiting(b) - waiting(a) || a.weekSets - b.weekSets;
  return (rested.length ? [...rested].sort(byNeed) : [...list].sort((a, b) => a.hoursLeft - b.hoursLeft || byNeed(a, b)))[0] ?? null;
}

/** 主役にできる部位。腹やふくらはぎなどの小さい部位しか種目がない部位は、ほかになければ使う */
export function mainParts(names: Iterable<string>, partsByName: PartsByName): Set<MenuPart> {
  const all = [...new Set(names)].flatMap(ex => { const primary = partsByName.get(ex)?.primary; return primary ? [{ part: partOf(primary), side: isSideLift(ex, primary) }] : []; });
  const big = all.filter(x => !x.side);
  return new Set((big.length ? big : all).map(x => x.part));
}
