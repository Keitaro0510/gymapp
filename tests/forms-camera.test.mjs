// カメラ（src/forms/camera.ts）が、寝る種目を足の側へ回したときに高くなる分のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameMove, liftFor } from '../src/forms/camera.ts';
import { FORM_LIST, loadMove } from '../src/forms/index.ts';
import { aim } from '../src/forms/motion.ts';

/** 寝る種目・水平近くまで倒れたままの種目と、足（お尻）の側の、横の向き */
const FEET = { 'bench-press': 0, 'dumbbell-bench-press': 0, 'dumbbell-fly': 0, 'skull-crusher': 0, crunch: 0, 'leg-raise': 0, 'hip-thrust': 0, 'one-arm-dumbbell-row': 180, 'ab-wheel': 180 };

test('カメラは、寝る種目だけ、足（お尻）の側へ回すほど高くなる。見本の向きと、それより頭の側では、少しも変わらない', async () => {
  for (const { id, label } of FORM_LIST) {
    const { info, at } = await loadMove(id), { yaw, pitch } = info.view, { lift } = frameMove(at, info.view, 0.83), feet = FEET[id];
    assert.equal(lift !== undefined, feet !== undefined, label);
    if (!lift) continue;
    assert.equal(lift(yaw), 0, `${label}: 見本の向き`); assert.equal(lift(feet + 180), 0, `${label}: 頭の側`);
    assert.ok(lift(feet) > 15 && lift(feet) <= 25 && pitch + lift(feet) > 26, `${label}: 足の側 ${lift(feet)}`);
    for (let y = -180; y < 180; y++) {
      assert.ok(Math.abs(lift(y + 1) - lift(y)) < 0.9, `${label}: 横 ${y}度で、急に動く`);
      assert.ok(Math.abs(lift(y + 360) - lift(y)) < 1e-9 && lift(y) <= lift(feet), `${label}: 横 ${y}度`);
    }
  }
});

test('カメラを高くする分: 体が起きる種目・もともと高い所から見る種目では、足さない。足の側が見本の向きでも、こわれない', () => {
  const flat = [aim(-90), aim(-100)], home = { yaw: 90, pitch: 10 }; // 頭が後ろ
  assert.ok(liftFor(flat, home)(0) > 20);
  assert.equal(liftFor([...flat, aim(180)], home), undefined, '途中で立つ'); assert.equal(liftFor(flat, { yaw: 90, pitch: 45 }), undefined, '高い所から');
  assert.equal(liftFor(flat, { yaw: 0, pitch: 10 })(0), 0, '足の側が見本の向き');
});
