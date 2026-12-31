// 引き出し線の席の決め方（src/avatar/callouts.ts）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EDGE, arrange, fitFrame } from '../src/avatar/callouts.ts';
import { FRAME } from '../src/avatar/frame.ts';
import { STILL } from '../src/avatar/still/data.ts';

const TEXT = 68;
const boxes = [[390, 774], [390, 690], [360, 560], [430, 620], [375, 470]].map(([width, height]) => ({ width, height }));
const tags = (side, muscles, box, widths) => muscles.map((m, i) => {
  const f = fitFrame(box.width, box.height), at = ([x, y]) => ({ x: f.x + x * f.scale, y: f.y + y * f.scale }), a = STILL[side].muscles[m];
  return { left: at(a.left), right: at(a.right), width: widths[i] };
});
const crosses = (a, b, c, d) => { const t = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return t(a, b, c) * t(a, b, d) < 0 && t(c, d, a) * t(c, d, b) < 0; };

test('枠は、置く場所の中に、縦横の比を保って、真ん中に収まる', () => {
  assert.deepEqual(fitFrame(600, 1380), { x: 0, y: 0, scale: 1 });
  const wide = fitFrame(1000, 690), tall = fitFrame(300, 1000);
  assert.equal(wide.scale, 0.5); assert.equal(wide.x, (1000 - FRAME.width / 2) / 2);
  assert.equal(tall.scale, 0.5); assert.equal(tall.y, (1000 - FRAME.height / 2) / 2);
});

test('どの部位の組でも、字は重ならず、画面の中にあり、線は交わらない', () => {
  let count = 0;
  for (const box of boxes) for (const side of ['front', 'back']) {
    const all = Object.keys(STILL[side].muscles);
    for (const a of all) for (const b of all) for (const c of all) {
      if (a === b || b === c || a === c) continue;
      const list = tags(side, [a, b, c], box, [98, 72, 72]), seats = arrange(list, box, TEXT), where = `${box.width}x${box.height} ${side} ${a} ${b} ${c}`;
      const used = seats.map((s, i) => ({ s, tag: list[i] })).filter(o => o.s);
      assert.equal(used.length, 3, where); count++;
      for (const { s, tag } of used) {
        assert.ok(s.y - TEXT >= 0 && s.y <= box.height, where);
        assert.ok(s.hand === 'left' ? s.bend >= EDGE : s.bend <= box.width - EDGE, where);
        assert.ok(Number.isFinite(tag[s.hand].x));
      }
      for (const [i, p] of used.entries()) for (const q of used.slice(i + 1)) {
        assert.ok(p.s.hand !== q.s.hand || Math.abs(p.s.y - q.s.y) >= TEXT, `${where}: 字が重なる`);
        assert.ok(!crosses({ x: p.s.bend, y: p.s.y }, p.tag[p.s.hand], { x: q.s.bend, y: q.s.y }, q.tag[q.s.hand]), `${where}: 線が交わる`);
      }
    }
  }
  assert.ok(count > 5000);
});

test('見本と同じ組: 胸は左上、肩の前は右上、腹はひじの高さ', () => {
  const box = { width: 390, height: 700 }, seats = arrange(tags('front', ['chest', 'delt_front', 'abs'], box, [98, 72, 72]), box, TEXT);
  assert.deepEqual(seats.map(s => s.hand).slice(0, 2), ['left', 'right']);
  assert.equal(seats[0].y, seats[1].y);
  assert.ok(seats[2].y > seats[0].y + TEXT && seats[2].y < box.height * 0.5);
});

test('低すぎる場所では、入る分だけ出す。何もなければ空', () => {
  const box = { width: 390, height: 150 }, seats = arrange(tags('front', ['chest', 'abs', 'quads'], box, [98, 72, 72]), box, TEXT);
  assert.deepEqual(seats.map(s => s !== null), [true, true, false]);
  assert.deepEqual(arrange([], box, TEXT), []);
});
