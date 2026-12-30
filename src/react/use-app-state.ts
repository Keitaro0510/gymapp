// state.ts の変更を React に伝える橋渡し。記録・種目・同期の状態を使う部品は、これを通して読む
import { useSyncExternalStore } from 'react';
import { getVersion, state, subscribe, type AppState } from '../state.ts';

/**
 * state を読み、変わったら（保存・送信・読み込み・ログイン）描き直す。
 * 返すのは、いつも同じ入れ物。変わったかは、中の項目（state.workouts など）を比べる（useMemo の依存に書くのは state ではなく state.workouts）
 */
export function useAppState(): AppState {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return state;
}
