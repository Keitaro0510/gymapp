// メニューの計算（src/coach/menu.ts）に、記録・種目・設定をつなぐ
import { exerciseDays, usualReps } from '../../coach/history.ts';
import type { MenuInput } from '../../coach/menu.ts';
import { nextTarget } from '../../coach/progression.ts';
import { exerciseTraits, repRange } from '../../coach/traits.ts';
import { restSecOf, type Settings } from '../../settings.ts';
import type { AppState } from '../../state.ts';

/** 同じ種目を何度も聞かれるので、1回だけ計算する */
function once<T>(f: (ex: string) => T): (ex: string) => T {
  const known = new Map<string, T>();
  return ex => {
    if (!known.has(ex)) known.set(ex, f(ex));
    return known.get(ex) as T;
  };
}

export type MenuSource = Omit<MenuInput, 'target' | 'minutes' | 'exclude'>;

export function menuSource({ workouts, partsByName, exerciseInfos }: Pick<AppState, 'workouts' | 'partsByName' | 'exerciseInfos'>, settings: Settings, now: Date): MenuSource {
  const { goal, goalChosen, stepByExercise } = settings;
  const daysOf = once(ex => exerciseDays(workouts, ex));
  const kindOf = once(ex => exerciseTraits(ex, partsByName.get(ex), daysOf(ex), stepByExercise[ex]).kind);
  return {
    workouts, exercises: exerciseInfos, partsByName, now, kindOf,
    next: once(ex => nextTarget(workouts, ex, partsByName.get(ex), goal, now, stepByExercise[ex], goalChosen)),
    restOf: ex => restSecOf(ex, kindOf(ex), settings),
    repsOf: ex => repRange(goal, kindOf(ex), goalChosen ? null : usualReps(daysOf(ex))),
  };
}

export const MINUTES = [30, 45, 60, 90] as const;
const MINUTES_KEY = 'gym:menu-minutes';

/** 前に選んだ時間（なければ45分） */
export function savedMinutes(): number {
  try {
    const v = Number(localStorage.getItem(MINUTES_KEY));
    return (MINUTES as readonly number[]).includes(v) ? v : 45;
  } catch { return 45; }
}
export function saveMinutes(minutes: number): void {
  try { localStorage.setItem(MINUTES_KEY, String(minutes)); } catch { /* 覚えられなくても、今のメニューは変わる */ }
}

