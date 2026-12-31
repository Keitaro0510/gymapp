// 重ねて開くもの（全画面の SubPage・シート）と、「戻る」・閉じる動きのつなぎ。画面を作る人は、直接使わなくてよい（useActive だけは使う）
import { createContext, useContext, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { overlayStore, pushLayer, type Overlay } from '../navigation.ts';
import { useStore } from './store.ts';

/** openOverlay で開いた画面の中に渡すもの（src/app.tsx の OverlayHost が渡す） */
export interface OverlayFrame {
  overlay: Overlay;
  /** false は、閉じる動きの途中 */
  open: boolean;
  /** この画面そのものを受け持つ SubPage・Sheet（最初に開いたもの）。中でさらに開くシートは、別に「戻る」を受ける */
  root: RefObject<object | null>;
  /** 閉じる動きが終わった */
  onExited(): void;
}
export const OverlayContext = createContext<OverlayFrame | null>(null);

/**
 * 開いている間、「戻る」で閉じられるようにする。
 * shown を Base UI の open に、onComplete を onOpenChangeComplete に渡す
 */
export function useLayer(open: boolean, onClose: () => void): { shown: boolean; onComplete(isOpen: boolean): void } {
  const frame = useContext(OverlayContext);
  const [me] = useState(() => ({}));
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; });
  // 開いた形で置くと、Base UI は入る動きを付けない（ぱっと出る）。閉じた形で置いて、描かれる前に開く
  const [placed, setPlaced] = useState(false);
  useLayoutEffect(() => setPlaced(true), []);
  const shown = placed && open && (frame?.open ?? true);
  const root = frame?.root;
  useLayoutEffect(() => {
    if (!shown) return;
    if (root && (root.current === null || root.current === me)) { root.current = me; return; } // openOverlay の分は、もう数えてある
    return pushLayer(() => close.current());
  }, [shown, root, me]);
  return {
    shown,
    onComplete(isOpen) { if (!isOpen && frame && !frame.open && root?.current === me) frame.onExited(); },
  };
}

/** この画面が、いま一番上に見えているか（ほかの画面やシートが重なっていれば false）。3D など、重い動きを止めるのに使う */
export function useActive(): boolean {
  const frame = useContext(OverlayContext);
  const top = useStore(overlayStore).at(-1);
  return frame ? top === frame.overlay : !top;
}

/** 閉じる動きの間は、最後に開いていたときの中身を残す（閉じると同時に中身を空にしても、空のまま動かない） */
export function useLast<T>(value: T, open: boolean): T {
  const last = useRef(value);
  if (open) last.current = value;
  return open ? value : last.current;
}
