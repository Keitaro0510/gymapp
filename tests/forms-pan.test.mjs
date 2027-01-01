// フォームの体を、2本の指で広げてずらしたときに、体が見えなくならないことのテスト（src/avatar/form-stage.ts の keepBody）。
// 描かずに、カメラの計算だけで見る（GPU はいらない）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector2, Vector3 } from 'three';
import { keepBody } from '../src/avatar/form-stage.ts';
import { frameMove, viewAxes } from '../src/forms/camera.ts';
import { FORM_LIST, loadMove } from '../src/forms/index.ts';
import { DEG, addScaled, lerp } from '../src/forms/math.ts';
import { poseAt } from '../src/forms/motion.ts';

/** 絵の幅と高さ・体を見せる所（題の下から、操作の上まで）の上と下。画面で測った px */
const SCREENS = { '390×844': [390, 515, 123, 445], '390×844 で、名前が2行': [390, 515, 170, 445], '横向き（844×390）': [403, 390, 76, 293] };
const ZOOM = 0.45; // いちばん広げたとき（2.2倍）

/** 1つの画面で、1つの種目を見る: ずらす・関節がどこに写るか。カメラの置き方は、player.ts の fit と、form-stage.ts の place と同じ */
function lookAt({ info, at }, [w, h, top, low]) {
  const tall = low - top, middle = (top + low) / 2, spot = frameMove(at, info.view, w / tall), distance = (spot.distance * h) / tall, [x, y, z] = spot.target;
  const camera = new PerspectiveCamera(20, w / h), target = [x, y - ((h / 2 - middle) * 2 * distance * Math.tan(10 * DEG)) / h, z];
  camera.position.set(...addScaled(target, viewAxes(info.view.yaw, info.view.pitch).toCamera, distance)); camera.lookAt(...target); camera.updateMatrixWorld();
  camera.zoom = 1 / ZOOM;
  const show = pan => { camera.setViewOffset(camera.aspect, 1, -pan.x, -pan.y, camera.aspect, 1); return p => { const v = new Vector3(...p).project(camera); return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]; }; };
  return {
    show, middle: [w / 2, middle], tall,
    move: (pan, dx, dy, joints) => keepBody(pan.set(pan.x + dx / h, pan.y + dy / h), joints, camera, ZOOM, { mid: middle / h - 0.5, tall: tall / h }),
    inside: ([a, b]) => a > 0 && a < w && b > top && b < low,
  };
}
const pointsOf = p => Array.from({ length: p.length / 3 }, (_, i) => [...p.subarray(i * 3, i * 3 + 3)]);

test('いちばん広げて、どの向きへ端までずらしても、体が見える所に残る（全部の種目の、始めと終わりの姿勢）', async () => {
  assert.ok(FORM_LIST.length >= 39);
  for (const [screen, size] of Object.entries(SCREENS)) for (const { id, label } of FORM_LIST) {
    const move = await loadMove(id), look = lookAt(move, size);
    for (const u of [0, 1]) for (let turn = 0; turn < 360; turn += 45) {
      const { p } = poseAt(move.at, u).rig.frame, pan = new Vector2(), [dx, dy] = [Math.cos(turn * DEG) * 12, Math.sin(turn * DEG) * 12];
      for (let i = 0; i < 80; i++) look.move(pan, dx, dy, p);
      const joints = pointsOf(p).map(look.show(pan)), near = Math.min(...joints.map(([a, b]) => Math.hypot(a - look.middle[0], b - look.middle[1])));
      const where = `${screen} ${label} ${u ? '終わり' : '始め'} ${turn}度の向き`;
      assert.ok(joints.filter(look.inside).length >= 2, `${where}: 見える関節が ${joints.filter(look.inside).length}個`);
      assert.ok(near < look.tall * 0.31, `${where}: いちばん近い関節が、真ん中から ${near.toFixed(0)}px（題や操作のきわに、手や足の先しか残らない）`);
    }
  }
});

test('ずらせる範囲は、せますぎない: 腕・脚・胴の、関節から遠い所も、見える所の真ん中（20px まで）へ持って来られる', async () => {
  const PARTS = [['armL', 'foreL'], ['armR', 'foreR'], ['foreL', 'handL'], ['foreR', 'handR'], ['thighL', 'shinL'], ['thighR', 'shinR'], ['shinL', 'footL'], ['shinR', 'footR'], ['neck', 'pelvis']];
  for (const { id, label } of FORM_LIST) {
    const move = await loadMove(id), look = lookAt(move, SCREENS['390×844']);
    for (const u of [0, 1]) for (const [a, b] of PARTS) {
      const { rig } = poseAt(move.at, u), point = lerp(rig.pos(a), rig.pos(b), 0.5), [x, y] = look.show(new Vector2())(point), pan = new Vector2();
      look.move(pan, look.middle[0] - x, look.middle[1] - y, rig.frame.p);
      const [left, top] = look.show(pan)(point), off = Math.hypot(left - look.middle[0], top - look.middle[1]);
      assert.ok(off < 20, `${label} ${u ? '終わり' : '始め'}: ${a}と${b}の間が、真ん中から ${off.toFixed(0)}px までしか来ない`);
    }
  }
});
