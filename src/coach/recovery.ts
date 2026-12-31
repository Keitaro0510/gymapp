// 回復の目安: 部位ごとに、最後に鍛えてからの時間で「直後・回復中・目安の時間を過ぎた」を出す。DOM にも通信にも触れない純粋な関数。
// 記録からの計算で、体の測定ではない。画面では「回復しました」と言い切らず、「目安の時間を過ぎました」と書く
import { rpeValue } from '../gym-rows.ts';
import { MUSCLES, type Muscle } from '../muscles.ts';
import { dayKey } from '../stats.ts';
import type { SetEntry, Workout } from '../types.ts';
import { median, pastWorkouts } from './common.ts';
import type { Levels, MuscleRecovery, PartsByName } from './types.ts';

// しきい値。調査をもとにした目安で、研究で決まった値ではない。調整したいときはここだけ直す
/** 主の部位として鍛えたあとの、目安の時間 */
const PRIMARY_HOURS = 48;
/** 補助だけで使ったあとの、目安の時間 */
const SECONDARY_HOURS = 24;
/** その日のその部位（主）がこのセット数以上なら、延ばす */
const MANY_SETS = 10, MANY_SETS_HOURS = 24;
/** その日のその部位の RPE の中央値がこれ以上なら、延ばす */
const HARD_RPE = 9, HARD_RPE_HOURS = 12;
/** いちばん長くてもここまで */
const MAX_HOURS = 72;
/** 全身を使う重い種目。このセット数以上やった日は、主の部位を初めから MAX_HOURS にする */
const HEAVY_LIFT = /デッドリフト|スクワット/;
const HEAVY_LIFT_SETS = 3;
/** 重い種目では、補助でも主の部位と同じに数える部位。デッドリフトの腰は主役と同じくらい働き、筋肉痛は24〜36時間がいちばん強い。24時間で「過ぎました」と言わない（出典は src/forms/SOURCES.md） */
const HEAVY_AS_PRIMARY: readonly Muscle[] = ['erector'];
/** 進みがこれより前は「直後」 */
const JUST_UNTIL = 1 / 3;

const HOUR_MS = 3600 * 1000;

/** ある部位を主に鍛えた、1日分（同じ日に2回やったら、まとめて1日。exerciseDays と同じ数え方） */
interface PrimaryDay {
  muscle: Muscle;
  /** その日の、最後の時刻 */
  at: Date;
  sets: number;
  rpes: number[];
  /** 重い種目ごとのセット数 */
  heavy: Map<string, number>;
}

function hoursFor(day: PrimaryDay): number {
  if (Math.max(0, ...day.heavy.values()) >= HEAVY_LIFT_SETS) return MAX_HOURS;
  const rpe = median(day.rpes);
  return Math.min(MAX_HOURS, PRIMARY_HOURS
    + (day.sets >= MANY_SETS ? MANY_SETS_HOURS : 0)
    + (rpe !== null && rpe >= HARD_RPE ? HARD_RPE_HOURS : 0));
}

/** 部位ごとの回復の目安（MUSCLES の順）。主で使った日と、補助で使った日のうち、いちばん遅く明けるもので決める */
export function muscleRecovery(workouts: readonly Workout[], partsByName: PartsByName, now: Date): MuscleRecovery[] {
  const primary = new Map<string, PrimaryDay>();
  const secondary = new Map<Muscle, Date>();
  const addPrimary = (muscle: Muscle, at: Date, s: SetEntry): void => {
    const key = `${muscle}|${dayKey(at)}`;
    let day = primary.get(key);
    if (!day) { day = { muscle, at, sets: 0, rpes: [], heavy: new Map() }; primary.set(key, day); }
    day.at = at;
    day.sets++;
    const rpe = rpeValue(s.rpe);
    if (rpe !== null) day.rpes.push(rpe);
    if (HEAVY_LIFT.test(s.ex)) day.heavy.set(s.ex, (day.heavy.get(s.ex) ?? 0) + 1);
  };
  for (const { at, w } of pastWorkouts(workouts, now)) { // 古い順なので、あとから見た時刻のほうが新しい
    for (const s of w.sets) {
      const parts = partsByName.get(s.ex);
      if (!parts?.primary) continue;
      addPrimary(parts.primary, at, s);
      for (const m of parts.secondary) {
        if (HEAVY_AS_PRIMARY.includes(m) && HEAVY_LIFT.test(s.ex)) addPrimary(m, at, s); else secondary.set(m, at);
      }
    }
  }

  return MUSCLES.map(({ id }): MuscleRecovery => {
    const uses = [...primary.values()].filter(d => d.muscle === id).map(d => ({ at: d.at, hours: hoursFor(d) }));
    const sub = secondary.get(id);
    if (sub) uses.push({ at: sub, hours: SECONDARY_HOURS });
    if (!uses.length) return { muscle: id, stage: 'none', lastAt: null, hoursLeft: 0, progress: 1 };

    const clearAt = (u: { at: Date; hours: number }): number => u.at.getTime() + u.hours * HOUR_MS;
    const slowest = uses.reduce((a, b) => (clearAt(b) > clearAt(a) || (clearAt(b) === clearAt(a) && b.at > a.at) ? b : a));
    const elapsed = Math.max(0, (now.getTime() - slowest.at.getTime()) / HOUR_MS);
    const progress = Math.min(1, elapsed / slowest.hours);
    return {
      muscle: id,
      stage: progress < JUST_UNTIL ? 'just' : progress < 1 ? 'recovering' : 'ready',
      lastAt: uses.reduce((a, b) => (b.at > a.at ? b : a)).at,
      hoursLeft: Math.ceil(Math.max(0, slowest.hours - elapsed)), // 切り上げ。回復中なのに「残り0時間」とは出さない
      progress,
    };
  });
}

/**
 * アバターの「回復」の濃さ。0 = 直後、1 = 目安の時間を過ぎた（記録がない部位も 1）。
 * 脊柱起立筋は、広背筋と僧帽筋の下にあるので、記録がなければ、上の筋肉と同じ濃さにする（背中の日のあと、背骨の両わきだけが明るく残らないように）
 */
export function recoveryLevels(r: readonly MuscleRecovery[]): Levels {
  const levels = Object.fromEntries(r.map(x => [x.muscle, x.progress])) as Record<Muscle, number>;
  if (r.some(x => x.muscle === 'erector' && x.stage === 'none')) levels.erector = Math.min(levels.lats, levels.upper_back);
  return levels;
}
