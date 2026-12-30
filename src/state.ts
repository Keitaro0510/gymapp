// 画面が共有する状態。記録と種目は Supabase が正で、ここにあるのは、サーバーの写しに送信待ちを重ねて作った「画面の形」。
// React の部品は src/react/use-app-state.ts の useAppState() を通して読む（変わったら描き直される）
import type { User } from '@supabase/supabase-js';
import type { Op, Server } from './data.ts';
import type { ExerciseInfo } from './gym-rows.ts';
import type { Parts } from './muscles.ts';
import type { StoredWorkout } from './types.ts';

/** 送るのを止めている理由。選んでもらうまで送らない */
export type SendBlocked = 'conflict' | 'stale_epoch' | 'error';

export interface AppState {
  /** 新しい順。サーバーの写し＋送信待ちから作る（src/sync.ts の rebuildView） */
  workouts: StoredWorkout[];
  /** 消していない種目（並び順） */
  exercises: string[];
  /** 消していない種目（部位つき） */
  exerciseInfos: ExerciseInfo[];
  /** 種目名 → 部位（消した種目も含む）。体の負荷の計算に使う */
  partsByName: Map<string, Parts>;

  /** サーバーの写し */
  server: Server | null;
  /** 送信待ちの操作 */
  outbox: Op[];
  currentUser: User | null;
  /** サーバーから読み込めた */
  remoteReady: boolean;
  loadingRemote: boolean;
  sending: boolean;
  sendBlocked: SendBlocked | null;
}

// ---------- 変更の知らせ（React の画面が、データが変わったら自分で描き直すため。maney-app の src/state.ts と同じ形） ----------
// 項目に代入すると、版の番号が上がり、subscribe した関数に知らせが届く。
// 保存・送信・読み込み（src/sync.ts）とログイン（src/auth.ts）は、どれも項目に代入するので、知らせる処理を書き足さなくてよい。
// - 同じ処理の中の代入（server・outbox・workouts を続けて変えるなど）は、まとめて1回だけ知らせる（マイクロタスクで）
// - 代入せずに中身だけ変えて画面に伝えたいときは、notifyChange() を呼ぶ

let version = 0;
let pending = false;
const listeners = new Set<() => void>();

/** 版の番号。state が変わるたびに 1 つ上がる（React の useSyncExternalStore の getSnapshot に使う） */
export function getVersion(): number { return version; }

/** state が変わったら listener を呼ぶ。戻り値を呼ぶと解除する */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** state が変わったと知らせる。版の番号はすぐ上がり、知らせはこの処理が終わってから1回だけ届く */
export function notifyChange(): void {
  version++;
  if (pending) return;
  pending = true;
  queueMicrotask(() => {
    pending = false;
    for (const listener of [...listeners]) listener();
  });
}

/** 項目に代入したら notifyChange() を呼ぶ入れ物にする（同じ値の代入では知らせない） */
function observed<T extends object>(initial: T): T {
  const values = { ...initial };
  const target = {} as T;
  for (const key of Object.keys(initial) as (keyof T)[]) {
    Object.defineProperty(target, key, {
      enumerable: true,
      get: () => values[key],
      set: (value: T[keyof T]) => {
        if (Object.is(values[key], value)) return;
        values[key] = value;
        notifyChange();
      },
    });
  }
  return target;
}

export const state: AppState = observed<AppState>({
  workouts: [],
  exercises: [],
  exerciseInfos: [],
  partsByName: new Map(),
  server: null,
  outbox: [],
  currentUser: null,
  remoteReady: false,
  loadingRemote: false,
  sending: false,
  sendBlocked: null,
});
