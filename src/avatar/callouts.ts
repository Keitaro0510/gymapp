// 引き出し線の置き方（計算だけ。描くのは callouts.tsx）。
// 体の左右の空いた所に席を3段ずつ作り、線が短く、交わらず、字にかからない組み合わせを選ぶ
import { FRAME } from './frame.ts';

export type Hand = 'left' | 'right';
export interface Point { x: number; y: number }
/** 1つの数字。left・right は、画面の左から・右から引くときの先（px）。width は字の幅 */
export interface Tag { left: Point; right: Point; width: number }
/** 数字の席。字は、画面の端から EDGE の所に、高さ y の線の上に乗る。線は bend まで横に進み、そこから先へ折れる */
export interface Seat { hand: Hand; y: number; bend: number }

export const EDGE = 20;
const ROWS = [0.15, 0.43, 0.7]; // 首の横・ひじの横・ひざの横（枠の高さに対して）

/** 枠（FRAME）を、置く場所の中に収めたときの、左上と倍率 */
export function fitFrame(width: number, height: number): { x: number; y: number; scale: number } {
  const scale = Math.min(width / FRAME.width, height / FRAME.height);
  return { x: (width - FRAME.width * scale) / 2, y: (height - FRAME.height * scale) / 2, scale };
}

const cross = (a: Point, b: Point, c: Point, d: Point) => {
  const turn = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
};

/** 席を決める。textHeight は字の高さ。置く場所が低すぎて席が足りなければ、後ろの数字は null（出さない） */
export function arrange(tags: readonly Tag[], box: { width: number; height: number }, textHeight: number): (Seat | null)[] {
  const frame = fitFrame(box.width, box.height), rows: number[] = [];
  for (const row of ROWS) {
    const y = Math.min(box.height - 8, Math.max(textHeight + 6, frame.y + frame.scale * FRAME.height * row)), last = rows[rows.length - 1];
    if (y >= textHeight && (last === undefined || y - last >= textHeight + 10)) rows.push(Math.round(y));
  }
  const place = (tag: Tag, hand: Hand, y: number) => {
    const tip = tag[hand], from = hand === 'left' ? tip.x : box.width - tip.x; // 端からの距離で考える
    const bend = Math.max(EDGE + 24, Math.min(EDGE + tag.width + 6, from - 12));
    const text = { a: hand === 'left' ? EDGE : box.width - EDGE - tag.width, b: hand === 'left' ? EDGE + tag.width : box.width - EDGE };
    return { seat: { hand, y, bend: hand === 'left' ? bend : box.width - bend } as Seat, tip, text };
  };
  type Placed = ReturnType<typeof place>;
  const start = (p: Placed): Point => ({ x: p.seat.bend, y: p.seat.y });
  /** p の線が、o の字をまたぐ */
  const over = (p: Placed, o: Placed) => [o.text.a, o.text.b].some(x => cross(start(p), p.tip, { x, y: o.seat.y - textHeight }, { x, y: o.seat.y - 1 }))
    || (p !== o && cross(start(p), p.tip, { x: o.text.a, y: o.seat.y }, { x: o.text.b, y: o.seat.y }));
  const clash = (p: Placed, q: Placed) => cross(start(p), p.tip, start(q), q.tip) || over(p, q) || over(q, p);
  let best: Placed[] = [], cost = Infinity;
  const count = Math.min(tags.length, rows.length * 2);
  const go = (done: Placed[], sum: number) => {
    if (sum >= cost) return;
    const tag = tags[done.length];
    if (!tag || done.length === count) { best = done; cost = sum; return; }
    for (const y of rows) for (const hand of ['left', 'right'] as const) {
      if (done.some(d => d.seat.hand === hand && d.seat.y === y)) continue;
      const next = place(tag, hand, y), length = Math.hypot(next.tip.x - next.seat.bend, (next.tip.y - y) * 1.3);
      // 同じ側に固めない。どちらでもよければ、左・右・左の順
      const crowd = done.filter(d => d.seat.hand === hand).length * 40 + ((hand === 'left') === (done.length % 2 === 0) ? 0 : 2), bad = done.filter(d => clash(d, next)).length * 5000 + (over(next, next) ? 300 : 0);
      go([...done, next], sum + length + crowd + bad);
    }
  };
  go([], 0);
  return tags.map((_, i) => best[i]?.seat ?? null);
}
