// グラフの部品が共通で使う、幅・見えたか・なぞる動き
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';

/** 部品の幅（px）。画面の幅が変わったら変わる。測るまでは 0 */
export function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = (): void => setWidth(el.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref]);
  return width;
}

/** 画面に入ったら true（1回だけ）。棒が立ち上がる・線が引かれる、の始まりに使う */
export function useSeen(ref: RefObject<HTMLElement | null>): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const watch = new IntersectionObserver(list => { if (list.some(e => e.isIntersecting)) setSeen(true); }, { rootMargin: '0px 0px -12% 0px' });
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref, seen]);
  return seen;
}

/** 押してから、なぞり始めたとみなすまで。縦のスクロールの始まりで、数字がちらつかないように */
const HOLD_MS = 70;
const START_PX = 4;
/** これより動いたら「なぞった」、動かなければ「押した」 */
const DRAG_PX = 8;
/** なぞって離したあと、もとの表示にもどるまで（読み終える間） */
const LINGER_MS = 900;

interface Press { id: number; box: DOMRect; x0: number; y0: number; x: number; y: number; live: boolean; dragged: boolean; before: number | null }

export interface Scrub {
  /** いくつ選べるか */
  count: number;
  /** 選べる、いちばん小さい番号（見せていない期間の点を、キーで選ばないように） */
  min?: number;
  selected: number | null;
  /** 選んでいないときに出しているもの（キーで動かし始める所）。なければ -1 */
  rest: number;
  /** 部品の左上からの px → 番号。どれでもなければ -1 */
  indexAt(x: number, y: number): number;
  onSelect(i: number | null): void;
  /** キーで上下に動く数（ヒートマップは、左右が1週間） */
  keyStep?: { x: number; y: number };
}

/**
 * なぞって値を見る動き。返したものを、グラフの一番外の要素に付ける（touch-action: pan-y の .ch-scrub も）。
 * - 横になぞると、指の下の値。離すと、少ししてもとにもどる
 * - 押すだけなら、その値を出したままにする。もう一度押すか、ほかの所を押すともどる
 * - キー（左右・Home・End・Esc）と、マウスを重ねる動きでも見られる
 */
export function useScrub(ref: RefObject<HTMLElement | null>, scrub: Scrub) {
  const now = useRef(scrub);
  useLayoutEffect(() => { now.current = scrub; });
  const press = useRef<Press | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const linger = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const shown = useRef<number | null>(null);

  const select = (i: number | null): void => {
    clearTimeout(linger.current);
    if (i !== null && (i < 0 || i >= now.current.count)) return;
    if (i === shown.current && i === now.current.selected) return;
    shown.current = i;
    now.current.onSelect(i);
  };
  const follow = (p: Press): void => select(now.current.indexAt(p.x - p.box.left, p.y - p.box.top));

  useEffect(() => {
    // 出したままの値は、ほかの所を押したらもどす
    const outside = (e: Event): void => { if (shown.current !== null && !ref.current?.contains(e.target as Node)) select(null); };
    document.addEventListener('pointerdown', outside, true);
    return () => { document.removeEventListener('pointerdown', outside, true); clearTimeout(hold.current); clearTimeout(linger.current); };
  }, [ref]);

  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.button !== 0 || press.current) return;
      const p: Press = { id: e.pointerId, box: e.currentTarget.getBoundingClientRect(), x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, live: false, dragged: false, before: e.pointerType === 'mouse' ? null : now.current.selected };
      press.current = p;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* もう離している */ }
      clearTimeout(linger.current);
      hold.current = setTimeout(() => { if (press.current === p) { p.live = true; follow(p); } }, HOLD_MS);
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const p = press.current;
      if (!p) {
        if (e.pointerType !== 'mouse') return;
        const box = e.currentTarget.getBoundingClientRect();
        select(now.current.indexAt(e.clientX - box.left, e.clientY - box.top));
        return;
      }
      if (p.id !== e.pointerId) return;
      p.x = e.clientX; p.y = e.clientY;
      const dx = Math.abs(p.x - p.x0);
      if (dx > START_PX) p.live = true;
      if (Math.hypot(dx, p.y - p.y0) > DRAG_PX) p.dragged = true;
      if (p.live) follow(p);
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const p = press.current;
      if (!p || p.id !== e.pointerId) return;
      press.current = null;
      clearTimeout(hold.current);
      if (p.dragged) { linger.current = setTimeout(() => select(null), LINGER_MS); return; }
      const i = now.current.indexAt(p.x - p.box.left, p.y - p.box.top);
      select(i === p.before ? null : i);
    },
    onPointerCancel() { // 縦のスクロールが始まった
      if (!press.current) return;
      press.current = null;
      clearTimeout(hold.current);
      select(null);
    },
    onPointerLeave(e: PointerEvent<HTMLElement>) { if (e.pointerType === 'mouse' && !press.current) select(null); },
    onKeyDown(e: KeyboardEvent<HTMLElement>) {
      const { count, min = 0, selected, rest, keyStep = { x: 1, y: 1 } } = now.current;
      const from = selected ?? rest;
      const to = { ArrowRight: from + keyStep.x, ArrowLeft: from - keyStep.x, ArrowUp: from + keyStep.y, ArrowDown: from - keyStep.y, Home: min, End: count - 1 }[e.key];
      if (e.key === 'Escape' && selected !== null) { e.preventDefault(); select(null); return; }
      if (to === undefined || count <= min) return;
      e.preventDefault();
      select(Math.min(count - 1, Math.max(min, to)));
    },
    onBlur() { select(null); },
    onContextMenu(e: { preventDefault(): void }) { e.preventDefault(); },
  };
}

/** なぞれるグラフの、読み上げの形。上下のスワイプ（VoiceOver）と左右のキーで、値を1つずつ読む */
export function sliderProps(label: string, count: number, at: number, text: string) {
  return { role: 'slider', tabIndex: 0, 'aria-label': label, 'aria-valuemin': 1, 'aria-valuemax': Math.max(1, count), 'aria-valuenow': Math.min(Math.max(1, count), Math.max(1, at + 1)), 'aria-valuetext': text } as const;
}
