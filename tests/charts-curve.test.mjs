// なめらかな線の計算（src/charts/curve.ts）: 点を必ず通る・点と点の間で行き過ぎない・広げても形が変わらない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaPath, dotsPath, linePath, slopes } from '../src/charts/curve.ts';

const pts = ys => ys.map((y, i) => ({ x: i * 10, y }));
/** 線の上を細かく見る */
const along = (p, n = 200) => Array.from({ length: n + 1 }, (_, i) => {
  const x = p[0].x + (p[p.length - 1].x - p[0].x) * i / n;
  return { x, y: yAt(p, x) };
});
const near = (a, b, e = .02) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`); // パスの数字は、小数2けたまで

/** 実際に描くパス（linePath の文字）を読み、x の所の高さを出す */
function yAt(p, x) {
  const [start, ...curves] = linePath(p).slice(1).split('C').map(c => c.split(' ').map(Number));
  let [x0, y0] = start;
  for (const [, y1, , y2, x3, y3] of curves) {
    // 横は等分なので、区間の中の割合が、そのまま曲線の割合になる
    if (x <= x3 + 1e-9) { const t = x3 > x0 ? (x - x0) / (x3 - x0) : 0, r = 1 - t; return r ** 3 * y0 + 3 * r * r * t * y1 + 3 * r * t * t * y2 + t ** 3 * y3; }
    [x0, y0] = [x3, y3];
  }
  return y0;
}

/** いろいろな形。間の空き方もそろえない */
const SHAPES = {
  '階段（同じ値が続いて、上がる）': pts([55, 55, 57.5, 57.5, 60, 60, 60, 62.5, 65, 65, 65]),
  '上がり下がり': pts([60, 40, 80, 30, 90, 20, 60]),
  '急に跳ねる': pts([10, 10, 10, 100, 10, 10]),
  '間隔がばらばら': [{ x: 0, y: 5 }, { x: 1, y: 9 }, { x: 30, y: 10 }, { x: 31, y: 2 }, { x: 100, y: 3 }],
};

test('線は、すべての点を通る', () => {
  for (const p of Object.values(SHAPES)) for (const q of p) near(yAt(p, q.x), q.y);
});

test('点と点の間で、行き過ぎない（両どなりの点の高さの間に、必ずおさまる）', () => {
  for (const [name, p] of Object.entries(SHAPES)) {
    for (let i = 0; i < p.length - 1; i++) {
      const lo = Math.min(p[i].y, p[i + 1].y), hi = Math.max(p[i].y, p[i + 1].y);
      for (let k = 0; k <= 40; k++) {
        const y = yAt(p, p[i].x + (p[i + 1].x - p[i].x) * k / 40);
        assert.ok(y >= lo - .02 && y <= hi + .02, `${name}: ${i} 番目のあとで ${y}（${lo}〜${hi}）`);
      }
    }
  }
});

test('同じ値が続く所は、まっすぐ', () => {
  const flat = pts([65, 65, 65, 65]);
  assert.deepEqual(slopes(flat), [0, 0, 0, 0]);
  for (const { y } of along(flat)) near(y, 65);
});

test('横と縦を別々に広げても、形は変わらない（期間を替えるとき、線をそのまま引きのばせる）', () => {
  const p = SHAPES['間隔がばらばら'], sx = 3.7, sy = -0.21, tx = 24, ty = 180;
  const moved = p.map(q => ({ x: q.x * sx + tx, y: q.y * sy + ty }));
  for (const { x, y } of along(p)) near(yAt(moved, x * sx + tx), y * sy + ty);
});

test('パスの文字: 1点は線を引かない・2点はまっすぐ・面は下まで閉じる', () => {
  assert.equal(linePath([]), '');
  assert.equal(linePath([{ x: 3, y: 4 }]), 'M3 4');
  assert.equal(linePath(pts([0, 30])), 'M0 0C3.33 10 6.67 20 10 30');
  assert.equal(areaPath(pts([0, 30]), 99), 'M0 0C3.33 10 6.67 20 10 30L10 99L0 99Z');
  assert.equal(areaPath([], 99), '');
  assert.equal(dotsPath([{ x: 1, y: 2 }, { x: 3.456, y: 4 }]), 'M1 2h0M3.46 4h0');
});

test('同じ時刻の点が並んでも、NaN にならない', () => {
  const p = [{ x: 5, y: 1 }, { x: 5, y: 9 }, { x: 8, y: 4 }];
  assert.ok(slopes(p).every(Number.isFinite));
  assert.doesNotMatch(linePath(p), /NaN|Infinity/);
});
