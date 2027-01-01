// カメラ（src/forms/camera.ts）が、寝る種目を足の側へ回したときに高くなる分のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameMove, liftFor, viewAxes } from '../src/forms/camera.ts';
import { placed } from '../src/forms/gear.ts';
import { FORM_LIST, loadMove } from '../src/forms/index.ts';
import { DEG, dot, sub } from '../src/forms/math.ts';
import { aim, poseAt } from '../src/forms/motion.ts';
import { BALLS, skinPoint } from '../src/forms/shape.ts';

/** 寝る種目・水平近くまで倒れたままの種目と、足（お尻）の側の、横の向き */
const FEET = { 'bench-press': 0, 'dumbbell-bench-press': 0, 'dumbbell-fly': 0, 'skull-crusher': 0, crunch: 0, 'leg-raise': 0, 'hip-thrust': 0, 'one-arm-dumbbell-row': 180, 'ab-wheel': 180 };
const HOME = { up: 0, back: 1 };

test('カメラは、寝る種目だけ、足（お尻）の側へ回すほど高くなる。見本の向きと、それより頭の側では、少しも変わらない', async () => {
  for (const { id, label } of FORM_LIST) {
    const { info, at } = await loadMove(id), { yaw, pitch } = info.view, { lift } = frameMove(at, info.view, 0.83), feet = FEET[id];
    assert.equal(lift !== undefined, feet !== undefined, label);
    if (!lift) continue;
    const up = y => lift(y).up;
    assert.deepEqual(lift(yaw), HOME, `${label}: 見本の向き`); assert.deepEqual(lift(feet + 180), HOME, `${label}: 頭の側`);
    assert.ok(up(feet) > 15 && up(feet) <= 25 && pitch + up(feet) > 26, `${label}: 足の側 ${up(feet)}`);
    for (let y = -180; y < 180; y++) {
      assert.ok(Math.abs(up(y + 1) - up(y)) < 0.9 && Math.abs(lift(y + 1).back - lift(y).back) < 0.01, `${label}: 横 ${y}度で、急に動く`);
      assert.ok(Math.abs(up(y + 360) - up(y)) < 1e-9 && up(y) <= up(feet), `${label}: 横 ${y}度`);
    }
  }
});

test('高くした分だけ離れるので、横のどこへ回しても、上げた重りと足は、体を収める所（スマホで 390×322）の中にある（題や操作の列にかからない）', async () => {
  for (const id of Object.keys(FEET)) {
    const { info, at } = await loadMove(id), { target, distance, lift } = frameMove(at, info.view, 390 / 322), points = [0, 0.5, 1].flatMap(u => {
      const { rig, gear } = poseAt(at, u);
      return [...BALLS.map(b => skinPoint(rig, b.rest, b.weights)), ...gear.flatMap(placed).flatMap(p => (p.shape === 'rod' && !p.veil ? [p.from, p.to] : []))];
    });
    for (let y = -180; y < 180; y += 10) {
      const { up, back } = lift(y), { toCamera, up: axis } = viewAxes(y, info.view.pitch + up);
      const most = Math.max(...points.map(p => sub(p, target)).map(p => Math.abs(dot(p, axis)) / ((distance * back - dot(p, toCamera)) * Math.tan(10 * DEG)))); // 1 = 収める所のふち
      assert.ok(most < 1.1, `${info.label}: 横 ${y}度で ${most.toFixed(2)}`);
    }
  }
});

test('カメラを高くする分: 体が起きる種目・もともと高い所から見る種目では、足さない。足の側が見本の向きでも、こわれない', () => {
  const flat = [aim(-90), aim(-100)], home = { yaw: 90, pitch: 10 }; // 頭が後ろ
  assert.ok(liftFor(flat, home)(0).up > 20);
  assert.equal(liftFor([...flat, aim(180)], home), undefined, '途中で立つ'); assert.equal(liftFor(flat, { yaw: 90, pitch: 45 }), undefined, '高い所から');
  assert.deepEqual(liftFor(flat, { yaw: 0, pitch: 10 })(0), HOME, '足の側が見本の向き');
});
