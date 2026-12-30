// 横になぞって、ページをめくる動き。カレンダーの月と、ふり返りが使う。React は読まない。
// - 位置 x は、ページの番号（小数）。指についてきて、離すと、ばねで近いページに止まる
// - 縦のなぞりは、画面のスクロールに渡す（置く所の CSS に touch-action: pan-y を付ける）
// - 中に、なぞりを自分で使う部品（スライダーなど）があれば、data-drag を付ける。その上では、めくらない
// - 描くのは、呼んだ側の onFrame。ここは位置と速さだけを決める

/** 端末の「視差効果を減らす」。オンなら、動かさずに、すぐ切り替える */
export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 位置（ページの番号）と速さ（ページ/秒） */
export interface Motion { x: number; v: number }

/** ばねを dt 秒だけ進める。細かく刻むので、描画が遅れても跳ねない */
export function spring({ x, v }: Motion, to: number, dt: number, stiffness: number, damping: number): Motion {
  for (let left = Math.min(dt, .1); left > 1e-6;) {
    const h = Math.min(left, 1 / 240);
    v += (stiffness * (to - x) - damping * v) * h;
    x += v * h;
    left -= h;
  }
  return { x, v };
}

/** 指を離したときに止まるページ。はじいた勢いの分も数える。start（なぞり始めのページ）から、1回で1ページまで */
export function landing(start: number, { x, v }: Motion, min: number, max: number): number {
  const to = Math.round(x + v * .18);
  return Math.min(max, Math.max(min, Math.min(start + 1, Math.max(start - 1, to))));
}

/** 端より先は、重くなる（ここで終わり、と指で分かる） */
export function resist(x: number, min: number, max: number): number {
  const edge = x < min ? min : x > max ? max : x;
  const over = x - edge;
  return over ? edge + Math.sign(over) * .3 * (1 - Math.exp(-Math.abs(over) * 1.8)) : x;
}

export interface SwipeOptions {
  /** 1ページ分の幅（px） */
  width(): number;
  range(): readonly [min: number, max: number];
  /** 動いている間、毎フレーム呼ぶ。true を返すと、止まったあとも呼び続ける（水の揺れが残っている間など） */
  onFrame(m: Motion, dt: number): boolean;
  /** いちばん近いページが変わった（指で半分を越えたとき） */
  onPage(i: number): void;
  reduced(): boolean;
}

const STIFFNESS = 210, DAMPING = 27;
/** これだけ動いたら、押したのではなく、なぞったとみなす（px） */
const SLOP = 8;
/** 画面の左の端。iPhone の「戻る」動作が始まる所なので、受けない */
const EDGE = 22;

interface Drag { id: number; x0: number; y0: number; from: number; start: number; at: number; x: number; v: number; on: boolean }

export class Swipe {
  /** 止まる先のページ */
  page: number;
  motion: Motion;
  private near: number;
  private o: SwipeOptions;
  private drag: Drag | null = null;
  private raf = 0;
  private last = 0;
  private swallow = false;

  constructor(start: number, options: SwipeOptions) {
    this.page = this.near = start;
    this.motion = { x: start, v: 0 };
    this.o = options;
  }

  /** i へめくる。続けて呼んでも、行き先が先に進む */
  go(i: number): void {
    const [min, max] = this.o.range();
    this.page = Math.min(max, Math.max(min, i));
    if (this.o.reduced()) this.motion = { x: this.page, v: 0 };
    this.wake();
  }

  /** めくらずに、すぐ i にする */
  jump(i: number): void {
    this.page = i;
    this.motion = { x: i, v: 0 };
    this.wake();
  }

  /** 次のフレームで描く（大きさが変わったとき・水を揺らしたいとき） */
  wake(): void {
    if (this.raf) return;
    this.last = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  /** el の上のなぞりを受ける。戻り値を呼ぶと、受けるのをやめる */
  attach(el: HTMLElement): () => void {
    const stop = new AbortController(), on = { signal: stop.signal };
    el.addEventListener('pointerdown', this.down, on);
    window.addEventListener('pointermove', this.move, on);
    window.addEventListener('pointerup', this.up, on);
    window.addEventListener('pointercancel', this.up, on);
    // なぞったあとの click は、押したことにしない
    el.addEventListener('click', e => { if (this.swallow) { this.swallow = false; e.stopPropagation(); e.preventDefault(); } }, { ...on, capture: true });
    return () => { stop.abort(); cancelAnimationFrame(this.raf); this.raf = 0; this.drag = null; };
  }

  private down = (e: PointerEvent): void => {
    this.swallow = false;
    if (this.drag || e.button !== 0 || (e.pointerType !== 'mouse' && e.clientX < EDGE)) return;
    if ((e.target as Element | null)?.closest?.('[data-drag]')) return; // なぞりを自分で使う部品の上
    this.drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, from: 0, start: this.page, at: e.timeStamp, x: 0, v: 0, on: false };
  };

  private move = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.on) {
      const dx = Math.abs(e.clientX - d.x0), dy = Math.abs(e.clientY - d.y0);
      if (Math.max(dx, dy) < SLOP) return;
      if (dy > dx) { this.drag = null; return; } // 縦はスクロール
      // ここから、指についていく。いま動いている途中でも、その場所からつかむ。
      // 端末が重いと、指の動きが1回にまとまって届くので、ここまでに動いた分も捨てない（素早くはじいたときに、めくれるように）
      Object.assign(d, { on: true, x0: d.x0 + Math.sign(e.clientX - d.x0) * SLOP, from: this.motion.x, x: this.motion.x });
      this.swallow = true;
      try { (e.target as Element | null)?.setPointerCapture?.(e.pointerId); } catch { /* もう離している */ }
      this.wake();
    }
    const [min, max] = this.o.range();
    const x = resist(d.from - (e.clientX - d.x0) / Math.max(1, this.o.width()), min, max);
    const dt = Math.max(1, e.timeStamp - d.at) / 1000;
    d.v = d.v * .55 + (x - d.x) / dt * .45;
    d.x = x;
    d.at = e.timeStamp;
  };

  private up = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    if (!d.on) return;
    const held = e.timeStamp - d.at > 90; // 指を止めてから離した
    this.motion = { x: d.x, v: held ? 0 : d.v };
    const [min, max] = this.o.range();
    this.page = e.type === 'pointercancel' ? Math.min(max, Math.max(min, Math.round(d.x))) : landing(d.start, this.motion, min, max);
    if (this.o.reduced()) this.motion = { x: this.page, v: 0 };
    this.wake();
  };

  private frame = (t: number): void => {
    const dt = this.last ? (t - this.last) / 1000 : 1 / 60;
    this.last = t;
    let moving = false;
    if (this.drag?.on) {
      this.motion = { x: this.drag.x, v: this.drag.v };
      moving = true;
    } else {
      this.motion = spring(this.motion, this.page, dt, STIFFNESS, DAMPING);
      moving = Math.abs(this.motion.x - this.page) > .0006 || Math.abs(this.motion.v) > .01;
      if (!moving) this.motion = { x: this.page, v: 0 };
    }
    const near = Math.round(this.motion.x);
    if (near !== this.near) { this.near = near; this.o.onPage(near); }
    const more = this.o.onFrame(this.motion, dt);
    this.raf = moving || more ? requestAnimationFrame(this.frame) : 0;
  };
}
