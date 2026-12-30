// 設定（目的・週の目標・休憩の長さ・重さの刻み・音・画面をつけたままにするか）。この端末の localStorage に覚える。
// - 今までの版の設定（gym:weekly-goal・gw_rest_sec）は、同じキーと形のまま引き継ぐ（前の版を開いても使える）
// - 壊れた値は最初の値に戻す。保存できない端末でも、画面の中では動く
// - localStorage は使うときに読むので、Node のテストからも読み込める（保存する場所は initSettings で差し替える）
import { restSecFor } from './coach/traits.ts';
import type { ExerciseKind, Goal } from './coach/types.ts';
import { createStore, type Store } from './store.ts';

export interface Settings {
  goal: Goal;
  /** 目的を、設定で自分で選んだか（`gym:goal` が保存されているか） */
  goalChosen: boolean;
  /** 週に何日やるか（1〜7） */
  weeklyGoal: number;
  /** 自分で決めた休憩の長さ（秒）。null なら、目的と種目の種類から決める */
  restSec: number | null;
  /** 種目ごとの休憩の長さ（秒） */
  restByExercise: Record<string, number>;
  /** 種目ごとの重さの刻み（kg） */
  stepByExercise: Record<string, number>;
  sound: boolean;
  /** 記録している間、画面を消さない */
  wakeLock: boolean;
}

type SettingsStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Key = keyof Settings;

const DEFAULTS: Settings = { goal: 'muscle', goalChosen: false, weeklyGoal: 3, restSec: null, restByExercise: {}, stepByExercise: {}, sound: true, wakeLock: true };

const GOALS: readonly unknown[] = ['muscle', 'strength', 'tone'] satisfies Goal[];
const isRest = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 10 && (v as number) <= 600;
const isStep = (v: unknown): v is number => typeof v === 'number' && v >= 0.1 && v <= 50;
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isMap = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 使える値だけを残す */
const pick = (map: Record<string, unknown>, ok: (v: unknown) => v is number): Record<string, number> =>
  Object.fromEntries(Object.entries(map).filter((e): e is [string, number] => ok(e[1])));

/** 項目ごとの、使える値かどうか */
const VALID: { [K in Key]: (v: unknown) => boolean } = {
  goal: v => GOALS.includes(v),
  goalChosen: isBool,
  weeklyGoal: v => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 7,
  restSec: v => v === null || isRest(v),
  restByExercise: isMap,
  stepByExercise: isMap,
  sound: isBool,
  wakeLock: isBool,
};

/** 項目ごとの、保存するキーと文字。文字が null なら、保存を消す（最初の値に戻る） */
const SAVED: { [K in Key]: [key: string, text: (s: Settings) => string | null] } = {
  goal: ['gym:goal', s => s.goalChosen ? s.goal : null],
  goalChosen: ['gym:goal', s => s.goalChosen ? s.goal : null],
  weeklyGoal: ['gym:weekly-goal', s => String(s.weeklyGoal)],
  restSec: ['gw_rest_sec', s => s.restSec === null ? null : String(s.restSec)],
  restByExercise: ['gym:rest-by-ex', s => mapText(s.restByExercise)],
  stepByExercise: ['gym:step-by-ex', s => mapText(s.stepByExercise)],
  sound: ['gym:sound', s => s.sound ? '1' : '0'],
  wakeLock: ['gym:wake-lock', s => s.wakeLock ? '1' : '0'],
};
const mapText = (map: Record<string, number>): string | null => Object.keys(map).length ? JSON.stringify(map) : null;

function browserStorage(): SettingsStorage | null {
  try { return globalThis.localStorage ?? null; } catch { return null; } // 端末の設定で使えないとき
}

function load(storage: SettingsStorage | null): Settings {
  const text = (key: Key): string | null => {
    try { return storage?.getItem(SAVED[key][0]) ?? null; } catch { return null; }
  };
  const json = (key: Key): Record<string, unknown> => {
    try { const v: unknown = JSON.parse(text(key) ?? ''); return isMap(v) ? v : {}; } catch { return {}; }
  };
  const number = (key: Key): unknown => { const t = text(key); return t ? Number(t) : undefined; };
  const flag = (key: Key): unknown => ({ 1: true, 0: false } as Record<string, boolean>)[text(key) ?? ''];
  const goal = text('goal');
  return {
    ...DEFAULTS,
    ...usable({ goal, weeklyGoal: number('weeklyGoal'), restSec: number('restSec'), restByExercise: json('restByExercise'), stepByExercise: json('stepByExercise'), sound: flag('sound'), wakeLock: flag('wakeLock') }),
    goalChosen: GOALS.includes(goal),
  };
}

/** 使える値の項目だけを残す */
function usable(patch: { [K in Key]?: unknown }): Partial<Settings> {
  const ok = Object.fromEntries(Object.entries(patch).filter(([key, v]) => VALID[key as Key]?.(v))) as Partial<Settings>;
  if (ok.restByExercise) ok.restByExercise = pick(ok.restByExercise, isRest);
  if (ok.stepByExercise) ok.stepByExercise = pick(ok.stepByExercise, isStep);
  return ok;
}

let storage = browserStorage();
const current = createStore<Settings>(load(storage));

export const settingsStore: Store<Settings> = {
  get: current.get,
  subscribe: current.subscribe,
  /** updateSettings と同じく端末にも覚える（変わった項目だけ） */
  set(next) {
    const before = current.get();
    const after = typeof next === 'function' ? next(before) : next;
    updateSettings(Object.fromEntries(Object.entries(after).filter(([key, v]) => !Object.is(v, before[key as Key]))));
  },
};

/** 設定を変えて、端末に覚える。使えない値の項目は変えない。goal を渡すと、自分で選んだことになる（goalChosen） */
export function updateSettings(patch: Partial<Settings>): void {
  const ok = usable(patch);
  if (ok.goal !== undefined) ok.goalChosen = true;
  else if (ok.goalChosen === false) ok.goal = DEFAULTS.goal;
  const next: Settings = { ...current.get(), ...ok };
  for (const key of Object.keys(ok) as Key[]) {
    const [name, text] = SAVED[key];
    const value = text(next);
    try {
      if (value === null) storage?.removeItem(name);
      else storage?.setItem(name, value);
    } catch { /* 覚えられなくても、今の画面では変わる */ }
  }
  if (Object.keys(ok).length) current.set(next);
}

/** セットの間の休憩（秒）。種目ごとに決めた長さ → 自分で決めた長さ → 目的と種目の種類、の順に見る */
export function restSecOf(ex: string, kind: ExerciseKind, settings: Settings = current.get()): number {
  const own = settings.restByExercise[ex];
  return isRest(own) ? own : settings.restSec ?? restSecFor(settings.goal, kind);
}

/** 保存する場所を決めて、読み直す（テスト用。アプリでは、読み込んだときに端末の localStorage を読む） */
export function initSettings(store: SettingsStorage | null = browserStorage()): void {
  storage = store;
  current.set(load(store));
}
