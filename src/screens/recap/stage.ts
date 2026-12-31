// ふり返りの舞台。めくる位置（ページの番号。小数）1つから、体・水・字の場所を決めて描く。
// 場面ごとに別の絵を出すのではなく、同じ体と同じ水の中を、写す場所だけが動いていく。React は読まない
import { FRAME } from '../../avatar/frame.ts';
import { spring, Swipe, type Motion } from '../calendar/swipe.ts';
import type { Shot } from './scenes.ts';

/** 体の箱の高さ（画面全体の高さを1とする）。いちばん寄った大きさで置いて、縮めて使う（拡大すると、ぼける） */
export const BODY = 1.42;

/** 画面の大きさ。top と safe は、上下の安全な余白（iPhone の時計や下の線）を除いた、上の端と高さ */
export interface View { w: number; h: number; top: number; safe: number }
interface Place { x: number; y: number; s: number }

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 体の箱の左上の場所と、縮める割合 */
export function place(shot: Shot, { w, h, top, safe }: View): Place {
  const unit = shot.size * safe / FRAME.height;
  return { x: shot.to[0] * w - shot.at[0] * unit, y: top + shot.to[1] * safe - shot.at[1] * unit, s: shot.size * safe / (BODY * h) };
}

/** 体の中の点（体の枠の単位）が、画面のどこに出るか */
export function project(shot: Shot, view: View, [px, py]: readonly [number, number]): { x: number; y: number } {
  const p = place(shot, view), unit = shot.size * view.safe / FRAME.height;
  return { x: p.x + px * unit, y: p.y + py * unit };
}

interface Look extends Place { water: number; shade: number }

export interface StageElements {
  /** 場所と大きさを変える箱と、その中で揺れる箱 */
  body: HTMLElement; turn: HTMLElement;
  /** 体の後ろの水・前の水 */
  back: HTMLElement; front: HTMLElement;
  shade: HTMLElement;
  /** 今どこかの印 */
  dot: HTMLElement;
}

export class Stage {
  readonly swipe: Swipe;
  view: View = { w: 390, h: 844, top: 0, safe: 844 };
  private els: StageElements | null = null;
  private pages = new Map<HTMLElement, number>();
  private shots: readonly Shot[] = [];
  /** 場面ごとの、いまの見え方。写し方や水の高さが変わると、少しずつ近づく */
  private now: Look[] = [];
  /** 場面が決めた水の高さ（写し方の water の代わり） */
  private water = new Map<number, number>();
  private sway: Motion = { x: 0, v: 0 };
  private speed = 0;
  private reduced: () => boolean;

  constructor(o: { onPage(i: number): void; reduced(): boolean }) {
    this.reduced = o.reduced;
    this.swipe = new Swipe(0, {
      width: () => this.view.w, range: () => [0, Math.max(0, this.shots.length - 1)],
      onPage: o.onPage, reduced: o.reduced, onFrame: (m, dt) => this.draw(m, dt),
    });
  }

  /** 舞台の部品を渡す。safe は、安全な余白の内側に置いた箱（高さを測る）。戻り値で片付ける */
  mount(root: HTMLElement, safe: HTMLElement, els: StageElements): () => void {
    this.els = els;
    const measure = (): void => {
      this.view = { w: root.clientWidth, h: root.clientHeight, top: safe.offsetTop, safe: safe.clientHeight };
      this.now = [];
      this.swipe.wake();
    };
    measure();
    const size = new ResizeObserver(measure), off = this.swipe.attach(root);
    size.observe(root);
    return () => { size.disconnect(); off(); this.els = null; };
  }

  /** 字の1枚。i 番目の場面の場所に置く */
  page(el: HTMLElement, i: number): () => void {
    this.pages.set(el, i);
    this.put(el, i - this.swipe.motion.x);
    return () => { this.pages.delete(el); };
  }

  setShots(shots: readonly Shot[]): void {
    this.shots = shots;
    this.now.length = Math.min(this.now.length, shots.length);
    if (this.swipe.page > shots.length - 1) this.swipe.jump(Math.max(0, shots.length - 1));
    this.swipe.wake();
  }

  /** i 番目の場面の水を、この高さにする。jump なら、すぐに */
  fill(i: number, level: number, jump = false): void {
    this.water.set(i, level);
    const look = this.now[i];
    if (jump && look) look.water = level;
    this.swipe.wake();
  }

  private put(el: HTMLElement, d: number): void {
    // 見えない間は、すぐ外で待たせる（場所が変わらないので、書き換えなくてよい）
    const shown = Math.abs(d) < .64, at = (shown ? d : Math.sign(d) * .64).toFixed(4);
    if (!shown && el.style.visibility === 'hidden' && el.style.getPropertyValue('--d') === at) return;
    el.style.setProperty('--d', at);
    el.style.opacity = Math.max(0, 1 - Math.abs(d) * 1.55).toFixed(3);
    el.style.visibility = shown ? 'visible' : 'hidden';
  }

  private draw({ x, v }: Motion, dt: number): boolean {
    const { els, view, shots } = this, n = shots.length - 1;
    if (!els || n < 0) return false;
    let busy = false;

    // 場面ごとの見え方を、決めた形に近づける
    const pull = this.reduced() ? 1 : 1 - Math.exp(-dt * 5.5);
    shots.forEach((shot, i) => {
      const want: Look = { ...place(shot, view), water: this.water.get(i) ?? shot.water, shade: shot.shade };
      const look = this.now[i];
      if (!look) { this.now[i] = want; return; }
      for (const k of ['x', 'y', 's', 'water', 'shade'] as const) {
        const gap = want[k] - look[k], near = k === 'x' || k === 'y' ? .2 : .0008;
        if (Math.abs(gap) < near) look[k] = want[k]; else { look[k] += gap * pull; busy = true; }
      }
    });

    // 前後の場面の間を、めくる位置でつなぐ
    const at = clamp(x, 0, n), i = Math.floor(at), t = at - i;
    const a = this.now[i], b = this.now[Math.min(n, i + 1)];
    if (!a || !b) return false;
    const over = at - x; // 端より先に引いた分
    const px = mix(a.x, b.x, t) + over * view.w * .7, py = mix(a.y, b.y, t), s = mix(a.s, b.s, t);

    // 水の中の体は、めくる勢いに少し遅れて揺れる
    let turn = 0;
    if (!this.reduced()) {
      const m = spring({ x: this.sway.x, v: this.sway.v - (v - this.speed) * 22 }, 0, dt, 42, 6);
      this.speed = v;
      const calm = Math.abs(m.x) < .04 && Math.abs(m.v) < .3;
      this.sway = calm ? { x: 0, v: 0 } : { x: clamp(m.x, -13, 13), v: m.v };
      turn = this.sway.x;
      busy ||= !calm;
    }
    els.body.style.transform = `translate3d(${px.toFixed(2)}px,${py.toFixed(2)}px,0) scale(${s.toFixed(4)})`;
    els.turn.style.transform = turn ? `rotateY(${turn.toFixed(2)}deg)` : 'none';
    const level = mix(a.water, b.water, t);
    els.back.style.setProperty('--level', (level + .012).toFixed(4));
    els.front.style.setProperty('--level', level.toFixed(4));
    els.shade.style.opacity = mix(a.shade, b.shade, t).toFixed(3);
    els.dot.style.transform = `translateX(${(clamp(x, -.3, n + .3) * 14).toFixed(2)}px)`;
    for (const [el, k] of this.pages) this.put(el, k - x);
    return busy;
  }
}
