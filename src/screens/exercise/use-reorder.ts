// 一覧の行を、右のつまみで動かして並べ替える。
// 動かしている間は、描き直さずに要素の transform だけを変える。離したら、新しい並びを1回だけ onDrop に渡す
import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { dropIndex, moved, type Slot } from './order.ts';

interface Drag {
  ids: readonly string[]; items: HTMLElement[]; slots: Slot[]; from: number; to: number;
  scroller: HTMLElement; startY: number; startScroll: number; y: number; frame: number; dropping: boolean;
}
/** 端からこの幅に指があると、一覧が動く */
const EDGE = 88, SPEED = 13, DROP_MS = 190;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export interface Reorder {
  /** 行（data-id を付けた li）を並べる ul に付ける */
  list: RefObject<HTMLUListElement | null>;
  /** つまみのボタンに付ける */
  grip(id: string): {
    onPointerDown(e: PointerEvent<HTMLElement>): void; onPointerMove(e: PointerEvent): void; onPointerUp(): void; onPointerCancel(): void;
    onKeyDown(e: KeyboardEvent): void;
  };
  /** 1つ上（-1）・下（1）へ。矢印キーと、読み上げの「上へ」「下へ」 */
  step(id: string, dir: 1 | -1): void;
}

/** enabled が変わったとき（つまんだまま、別の指で「完了」を押したなど）は、途中の並べ替えをやめる */
export function useReorder(ids: readonly string[], enabled: boolean, onDrop: (ids: string[]) => void): Reorder {
  const list = useRef<HTMLUListElement>(null);
  const drag = useRef<Drag | null>(null);

  const clear = (): void => {
    const d = drag.current;
    if (!d) return;
    cancelAnimationFrame(d.frame);
    for (const el of d.items) { el.style.transform = ''; el.removeAttribute('data-moving'); }
    list.current?.removeAttribute('data-sorting');
    drag.current = null;
  };
  useEffect(() => clear, [enabled]);

  const tick = (): void => {
    const d = drag.current;
    if (!d || d.dropping) return;
    const own = d.slots[d.from] as Slot, first = d.slots[0] as Slot, last = d.slots.at(-1) as Slot;
    const box = d.scroller.getBoundingClientRect();
    const over = Math.min(0, d.y - box.top - EDGE) + Math.max(0, d.y - box.bottom + EDGE);
    if (over) d.scroller.scrollTop += clamp(over / EDGE, -1, 1) * SPEED;
    const dy = clamp(d.y - d.startY + d.scroller.scrollTop - d.startScroll, first.top - own.top, last.top + last.height - own.top - own.height);
    (d.items[d.from] as HTMLElement).style.transform = `translateY(${dy}px) scale(1.02)`;
    const to = dropIndex(d.slots, d.from, dy);
    if (to !== d.to) {
      d.to = to;
      d.items.forEach((el, i) => {
        if (i === d.from) return;
        const by = i > d.from && i <= to ? -own.height : i < d.from && i >= to ? own.height : 0;
        el.style.transform = by ? `translateY(${by}px)` : '';
      });
    }
    d.frame = requestAnimationFrame(tick);
  };

  /** 離した場所へ、行をすべらせてから、並びを決める */
  const drop = (cancel: boolean): void => {
    const d = drag.current;
    if (!d || d.dropping) return;
    d.dropping = true;
    cancelAnimationFrame(d.frame);
    const to = cancel ? d.from : d.to;
    const own = d.slots[d.from] as Slot, goal = d.slots[to] as Slot;
    const el = d.items[d.from] as HTMLElement;
    el.setAttribute('data-moving', 'drop');
    el.style.transform = `translateY(${to > d.from ? goal.top + goal.height - own.height - own.top : goal.top - own.top}px)`;
    if (cancel) d.items.forEach((other, i) => { if (i !== d.from) other.style.transform = ''; });
    setTimeout(() => {
      if (drag.current !== d) return;
      clear(); // 並びが変わった描き直しは、次に画面に出るまでに終わるので、もどって見えることはない
      if (to !== d.from) onDrop(moved(d.ids, d.from, to));
    }, DROP_MS);
  };

  const step = (id: string, dir: 1 | -1): void => {
    const from = ids.indexOf(id), to = from + dir;
    if (drag.current || from < 0 || to < 0 || to >= ids.length) return;
    onDrop(moved(ids, from, to));
  };

  return {
    list, step,
    grip: id => ({
      onPointerDown(e) {
        const ul = list.current, scroller = ul?.closest<HTMLElement>('.page-body');
        if (e.button !== 0 || drag.current || !ul || !scroller) return;
        const items = [...ul.children] as HTMLElement[];
        const from = items.findIndex(el => el.dataset.id === id);
        const own = items[from];
        if (!own) return;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { return; } // もう離している
        ul.setAttribute('data-sorting', '');
        own.setAttribute('data-moving', 'drag');
        drag.current = {
          ids: items.map(el => el.dataset.id ?? ''), items, slots: items.map(el => ({ top: el.offsetTop, height: el.offsetHeight })), from, to: from,
          scroller, startY: e.clientY, startScroll: scroller.scrollTop, y: e.clientY, frame: 0, dropping: false,
        };
        tick();
      },
      onPointerMove(e) { if (drag.current) drag.current.y = e.clientY; },
      onPointerUp() { drop(false); },
      onPointerCancel() { drop(true); },
      onKeyDown(e) {
        const dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        if (!dir) return;
        e.preventDefault();
        const button = e.currentTarget as HTMLElement;
        step(id, dir);
        requestAnimationFrame(() => button.focus()); // 行を入れ替えると、選んでいた所が外れる
      },
    }),
  };
}
