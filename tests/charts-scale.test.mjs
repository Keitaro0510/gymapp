// 目盛りと、見せる範囲の計算（src/charts/scale.ts）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearest, timeTicks, topOf, unitPoints, valueRange, viewOf } from '../src/charts/scale.ts';

const day = (y, m, d) => new Date(y, m - 1, d).getTime();
const DAY = 86400000;

test('値の範囲: 線が上下のふちに付かないように、少し広げる', () => {
  const { lo, hi } = valueRange([55, 60, 65]);
  assert.ok(lo < 55 && lo > 50, `${lo}`);
  assert.ok(hi > 65 && hi < 68, `${hi}`);
});

test('値の範囲: 同じ値だけ・0 だけ・1つだけでも、幅がある', () => {
  for (const values of [[65, 65, 65], [0, 0], [40], []]) {
    const { lo, hi } = valueRange(values);
    assert.ok(Number.isFinite(lo) && Number.isFinite(hi) && hi > lo, `${values}: ${lo}〜${hi}`);
  }
  const { lo, hi } = valueRange([65, 65]);
  assert.ok(Math.abs((lo + hi) / 2 - 65) < 1e-9, '同じ値だけなら、線は真ん中の高さ');
});

test('棒の高さの基準: いちばん大きい値。全部 0 でも、割り算できる', () => {
  assert.equal(topOf([5600, 6300]), 6300);
  assert.equal(topOf([0, 0]), 1);
  assert.equal(topOf([]), 1);
});

test('もとの座標 → 画面の px: どの点も、時刻と値のとおりの場所に来る', () => {
  const points = [{ t: day(2026, 9, 1), v: 55 }, { t: day(2026, 10, 15), v: 60 }, { t: day(2026, 12, 28), v: 65 }];
  const box = { left: 24, right: 366, top: 14, bottom: 186 };
  const range = { from: day(2026, 10, 1), to: day(2026, 12, 31), lo: 50, hi: 70 };
  const units = unitPoints(points);
  const v = viewOf(points, range, box);
  points.forEach((p, i) => {
    const x = v.tx + v.sx * units[i].x, y = v.ty + v.sy * units[i].y;
    const wantX = 24 + (p.t - range.from) / (range.to - range.from) * 342, wantY = 186 - (p.v - 50) / 20 * 172;
    assert.ok(Math.abs(x - wantX) < 1e-6 && Math.abs(y - wantY) < 1e-6, `${i}: ${x},${y}`);
  });
});

test('もとの座標 → 画面の px: 1点だけ・同じ値だけでも、ちゃんとした場所になる', () => {
  const box = { left: 24, right: 366, top: 14, bottom: 186 };
  for (const points of [[{ t: 5 * DAY, v: 60 }], [{ t: 5 * DAY, v: 60 }, { t: 9 * DAY, v: 60 }]]) {
    const { lo, hi } = valueRange(points.map(p => p.v));
    const v = viewOf(points, { from: points[0].t, to: points[points.length - 1].t, lo, hi }, box);
    const at = unitPoints(points).map(u => [v.tx + v.sx * u.x, v.ty + v.sy * u.y]);
    for (const [x, y] of at) assert.ok(x >= 24 && x <= 366 && Math.abs(y - 100) < 1e-6, `${x},${y}`);
    if (points.length === 1) assert.equal(at[0][0], 195, '1点だけなら、真ん中');
  }
});

test('いちばん近い点を選ぶ（指の下の点）', () => {
  const xs = [24, 40, 100, 366];
  assert.equal(nearest(xs, -50), 0);
  assert.equal(nearest(xs, 31), 0);
  assert.equal(nearest(xs, 33), 1);
  assert.equal(nearest(xs, 71), 2);
  assert.equal(nearest(xs, 9999), 3);
  assert.equal(nearest([], 10), -1);
});

test('横軸の目盛り: 範囲に合わせて、日・月・年で、重ならない数だけ', () => {
  const texts = (from, to, max = 5) => timeTicks(from, to, max).map(t => t.text);
  assert.deepEqual(texts(day(2026, 9, 15), day(2026, 12, 30)), ['10月', '11月', '12月']);
  assert.deepEqual(texts(day(2026, 12, 25), day(2026, 12, 30), 6), ['12/26', '12/27', '12/28', '12/29', '12/30'].slice(0, 5));
  const year = texts(day(2025, 11, 10), day(2026, 12, 30));
  assert.ok(year.includes('2026年'), `年が変わる所には、年を出す: ${year}`);
  for (const [from, to] of [[day(2020, 3, 3), day(2026, 12, 30)], [day(2026, 1, 1), day(2026, 12, 30)], [day(2026, 12, 1), day(2026, 12, 30)], [day(2026, 12, 30), day(2026, 12, 30)]]) {
    const ticks = timeTicks(from, to, 5);
    assert.ok(ticks.length <= 5, `${ticks.map(t => t.text)}`);
    for (const t of ticks) assert.ok(t.t > from && t.t <= to);
  }
});
