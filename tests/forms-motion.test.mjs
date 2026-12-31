// 種目を書くための部品（src/forms/motion.ts）の、向きと位置を決めるもののテスト。値は README.md の説明と合わせる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dist, dot, norm, sub } from '../src/forms/math.ts';
import { aim, armsDown, aside, barOf, clock, ease, fromHands, hold, keys, mix, reachTo, stand, stepOf, torso, SPOT } from '../src/forms/motion.ts';
import { armOf, solve } from '../src/forms/rig.ts';

const near = (a, b, within, message) => assert.ok(Math.abs(a - b) <= within, `${message}: ${a}（${b} ± ${within}）`);
const nearAll = (a, b, within, message) => a.forEach((x, i) => near(x, b[i], within, `${message}[${i}]`));

test('向き: aim は体の前後、aside は体の横。角度は真下から', () => {
  nearAll(aim(0), [0, -1, 0], 1e-9, '真下'); nearAll(aim(90), [0, 0, 1], 1e-9, '前'); nearAll(aim(180), [0, 1, 0], 1e-9, '真上'); nearAll(aim(-90), [0, 0, -1], 1e-9, '後ろ');
  nearAll(aside(0), [0, -1, 0], 1e-9, '真下'); nearAll(aside(90), [1, 0, 0], 1e-9, '左の真横'); nearAll(aside(180), [0, 1, 0], 1e-9, '真上');
  const plane = aside(90, 30);
  near(plane[2], 0.5, 1e-9, '30度前へ寄せる'); near(plane[1], 0, 1e-9, '高さは変わらない');
  for (const v of [aim(37, 12), aside(63, 20)]) near(Math.hypot(...v), 1, 1e-9, '長さ1');
});

test('道すじ: 決めた点をちょうど通り、行きすぎない。前と後ろは、端の値のまま', () => {
  const points = [[0, 1], [0.3, 1.02], [0.6, 0.4], [1, 0.4]];
  for (const [u, v] of points) near(keys(u, points), v, 1e-9, `u=${u}`);
  for (let u = 0; u <= 1; u += 0.01) assert.ok(keys(u, points) <= 1.02 + 1e-9 && keys(u, points) >= 0.4 - 1e-9, `行きすぎ u=${u}`);
  assert.equal(keys(-1, points), 1); assert.equal(keys(2, points), 0.4);
  nearAll(keys(0.5, [[0, [0, 1, 2]], [1, [0, 3, 0]]]), [0, 2, 1], 1e-9, '位置でも同じ');
  nearAll(mix([0, 0, 0], [1, 2, 4], 0.25), [0.25, 0.5, 1], 1e-9, 'mix');
});

test('時間: 1周の長さは4つの和。行きと戻りの端で u が 0 と 1、力は work の側で強い', () => {
  const tempo = { out: 2, hold: 0.5, back: 1, rest: 0.5, work: 'back' }, c = clock(tempo);
  assert.equal(c.period, 4);
  near(c.at(0).u, 0, 1e-9, '始め'); near(c.at(2.2).u, 1, 1e-9, '止める'); near(c.at(3.8).u, 0, 1e-9, '休む'); near(c.at(4.7).u, c.at(0.7).u, 1e-9, 'くり返す'); near(c.at(-0.2).u, 0, 1e-9, '前へもどしても同じ');
  assert.ok(c.at(2.9).effort > c.at(1).effort, '押すのが back なら、back で強く光る');
  assert.equal(ease(0), 0); assert.equal(ease(1), 1);
});

test('場面: 1回の中で、始め・行き・終わり・戻りが1度ずつ、この順に来る。終わりから動き出したら、すぐ戻り', () => {
  // 止める時間がない（hold や rest が 0 の）種目でも、4つとも来る
  for (const tempo of [{ out: 2, hold: 0.4, back: 1.3, rest: 0.6, work: 'back' }, { out: 1.2, hold: 0, back: 1.8, rest: 0, work: 'out' }]) {
    const { period, at } = clock(tempo), seen = [];
    for (let t = 0; t < period; t += 0.002) { const step = stepOf(at(t)); if (step !== seen.at(-1)) seen.push(step); }
    assert.deepEqual(seen, [0, 1, 2, 3, 0], '戻りきったら、もう始め');
    const turn = tempo.out + tempo.hold;
    assert.equal(stepOf(at(turn - 0.001)), 2); assert.equal(stepOf(at(turn + 0.15)), 3);
  }
  // 同じ姿勢でも、行きの途中と戻りの途中は、別の場面
  assert.equal(stepOf({ u: 0.95, phase: 'out' }), 2); assert.equal(stepOf({ u: 0.95, phase: 'back' }), 3);
  assert.equal(stepOf({ u: 0.05, phase: 'out' }), 0); assert.equal(stepOf({ u: 0.05, phase: 'back' }), 3);
  assert.equal(stepOf({ u: 0, phase: 'out' }), 0); assert.equal(stepOf({ u: 1, phase: 'hold' }), 2);
});

test('reachTo: 肘がほぼ伸びる所のバー。fromHands: その逆（手を動かさずに胴を置く）', () => {
  const body = stand({ lean: 60, bend: 25 }), grip = at => hold(at, { width: 0.5, elbow: [0.4, 0.6, -1] });
  const low = reachTo(body, [0, 0.9, torso(body).at(SPOT.shoulders)[2]], [0, -1, 0], grip, 9);
  near(armOf(body, grip(low)).state.bend, 9, 0.01, '肘の曲げ');
  const arms = hold([0, 2.2, 0], { width: 0.62, elbow: [0.5, -1, 0] }), hang = fromHands(arms, [0, -1, 0], { lean: 4 }, 12);
  near(armOf(hang, arms).state.bend, 12, 0.01, 'ぶら下がったときの肘の曲げ'); near(torso(hang).at(SPOT.shoulders)[2], 0, 1e-9, '肩は手の真下');
  assert.equal(hang.lean, 4);
});

test('stand: 膝の曲げ −3 は、休めの姿勢と同じまっすぐ。足は、置いた所のまま', () => {
  const at = bend => solve({ ...stand({ width: 0.24, out: 8, y: 0.12, heel: 20, hips: 0.03, bend }), arms: armsDown() }), straight = at(-3), soft = at(3);
  for (const s of ['L', 'R']) {
    near(straight.leg[s].bend, -3, 1e-6, '膝'); near(straight.leg[s].miss, 0, 1e-9, '届く');
    for (const j of ['foot', 'toes']) assert.ok(dist(straight.pos(j + s), soft.pos(j + s)) < 1e-9, '足は動かない');
    assert.ok(straight.pos(`shin${s}`)[2] < soft.pos(`shin${s}`)[2] - 0.01, '膝が後ろへ下がって、まっすぐになる');
  }
});

test('barOf: 前腕だけを回すと、肘の場所が変わらずに、バーが弧を描く', () => {
  const body = stand({ lean: 3 }), elbows = [], bars = [];
  for (const u of [0, 0.25, 0.5, 0.75, 1]) {
    const bar = barOf(body, { upper: aim(10, 8), bend: mix(15, 130, u), toward: [0, 0, 1], turn: 0 });
    const rig = solve({ ...body, arms: hold(bar, { width: 0.42, style: 'under', elbow: [0.3, -1, -0.5] }) });
    assert.equal(bar[0], 0); near(rig.arm.L.miss, 0, 1e-6, '手が届く');
    elbows.push(rig.pos('foreL')); bars.push(bar);
  }
  for (const e of elbows) assert.ok(dist(e, elbows[0]) < 0.06, `肘が動いた距離 ${dist(e, elbows[0])}`);
  assert.ok(bars.at(-1)[1] > bars[0][1] + 0.4, '上まで巻く');
  const down = barOf(body, { upper: aim(6, 6), bend: 90, toward: [0, 0, 1], turn: 180 }), up = barOf(body, { upper: aim(6, 6), bend: 90, toward: [0, 0, 1], turn: 0 });
  assert.ok(up[1] > down[1], '下から握るとバーは手のひらの上、上から握ると手のひらの下');
  near(dot(norm(sub(up, down)), [0, 1, 0]), 1, 0.05, 'その差はほぼ上下');
});
