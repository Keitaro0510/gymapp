// 骨で体を曲げる計算（src/avatar/skin.ts）と、フォーム用の体のデータ（form-body.glb）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BONES, BONE_REST, GRAD, boneTable, fillBones, mirrorBone } from '../src/avatar/skin.ts';
import { restFrame, solve } from '../src/forms/rig.ts';
import { JOINTS, MODEL_OFFSET, restOf } from '../src/forms/skeleton.ts';

const tableOf = frame => { const t = boneTable(); fillBones(frame, t); return t; };
/** 体のデータの点 v が、関節 i にだけ付いているときの、いまの位置 */
function moved(t, i, [x, y, z]) {
  const [a, b, c, w, tx, ty, tz] = t.subarray(i * 8, i * 8 + 7);
  const u = 2 * (b * z - c * y), v = 2 * (c * x - a * z), s = 2 * (a * y - b * x);
  return [x + w * u + b * s - c * v + tx, y + w * v + c * u - a * s + ty, z + w * s + a * v - b * u + tz];
}
const near = (a, b, eps, message) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < eps, `${message}: ${a} / ${b}`));
const model = p => p.map((v, i) => v - MODEL_OFFSET[i]);
const stand = { hips: [0, 0.88, 0], legs: { sole: [0.1, 0, 0.04] } };

test('休めの姿勢では、体のデータがそのままの形で W に来る', () => {
  const t = tableOf(restFrame());
  BONES.forEach((name, i) => near(moved(t, i, [0.1, 1.2, -0.05]), [0.1 + MODEL_OFFSET[0], 1.2 + MODEL_OFFSET[1], -0.05 + MODEL_OFFSET[2]], 1e-6, name));
});

test('どの関節も、決められた位置を中心に回る（補助の関節も、両どなりの骨から離れない）', () => {
  const { frame } = solve({ hips: [0, 0.42, -0.2], lean: 34, spine: 10, arms: { upper: [0.3, 0.6, 1], bend: 80, toward: [0, 1, 0], turn: 150, wrist: 20 }, legs: { sole: [0.17, 0, 0.04] } });
  const t = tableOf(frame), at = j => { const i = JOINTS.indexOf(j) * 3; return [...frame.p.subarray(i, i + 3)]; };
  for (const [bone, joint] of [['chest', 'chest'], ['sh1L', 'armL'], ['sh3R', 'armR'], ['armL', 'armL'], ['elb2R', 'foreR'], ['tw2L', 'foreL'], ['wr1R', 'handR'], ['handL', 'handL'], ['hip2L', 'thighL'], ['kne3R', 'shinR'], ['toesL', 'toesL']]) {
    near(moved(t, BONES.indexOf(bone), model(restOf(joint))), at(joint), 1e-4, bone);
  }
  // 前腕のひねりは、手首の側でも前腕の軸からずれない
  near(moved(t, BONES.indexOf('tw3L'), model(restOf('handL'))), at('handL'), 1e-4, 'tw3L の手首');
});

test('腕を真上から後ろまで動かしても、補助の関節が裏返って飛ばない', () => {
  let before = null;
  for (let e = 120; e <= 205; e += 1) {
    const a = (e * Math.PI) / 180;
    const t = tableOf(solve({ ...stand, arms: { upper: [0.1, -Math.cos(a), Math.sin(a)], bend: 20, toward: [0, Math.sin(a), Math.cos(a)], turn: 90 } }).frame);
    if (before) for (const bone of ['sh1L', 'sh2L', 'sh3L', 'sh1R', 'sh2R', 'sh3R']) near(moved(t, BONES.indexOf(bone), [0.16, 1.2, 0]), moved(before, BONES.indexOf(bone), [0.16, 1.2, 0]), 0.02, `${bone} ${e}度`);
    before = t;
  }
});

test('前腕を内へいっぱいにひねっても、ひねりが途中で逆に回らない', () => {
  let before = null;
  for (let turn = 0; turn <= 180; turn += 3) {
    const t = tableOf(solve({ ...stand, arms: { upper: [0.1, -1, 0], bend: 90, toward: [0, 0, 1], turn } }).frame);
    if (before) for (const bone of ['tw1L', 'tw2L', 'tw3R', 'wr1R', 'wr2L']) near(moved(t, BONES.indexOf(bone), [0.25, 0.95, -0.05]), moved(before, BONES.indexOf(bone), [0.25, 0.95, -0.05]), 0.03, `${bone} ${turn}度`);
    before = t;
  }
});

test('左右対称の姿勢では、左の関節が右の関節の鏡になる', () => {
  const t = tableOf(solve({ ...stand, arms: { upper: [1, 0.2, 0.3], bend: 70, toward: [0, 1, 0], turn: 120 } }).frame);
  for (let i = 0; i < mirrorBone(6); i++) {
    const [x, y, z] = moved(t, i, [-0.12, 1.1, 0.03]);
    near(moved(t, mirrorBone(i), [0.12, 1.1, 0.03]), [-x, y, z], 1e-4, BONES[i]);
  }
});

const glb = readFileSync(new URL('../src/avatar/form-body.glb', import.meta.url));
const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
test('フォーム用の体のデータ: 1.2MB・15万三角形まで。骨の番号・重み・重みの変わり方がある', () => {
  assert.ok(glb.length <= 1.2 * 1024 * 1024, `${glb.length} バイト`);
  assert.deepEqual(json.nodes.map(n => n.name).sort(), ['core', 'muscles', 'skin']);
  assert.ok(json.meshes.reduce((s, m) => s + json.accessors[m.primitives[0].indices].count / 3, 0) * 2 <= 150000);
  for (const mesh of json.meshes) {
    const at = mesh.primitives[0].attributes;
    for (const n of ['POSITION', 'NORMAL', '_REG', '_WGT', '_JNT', '_BON', '_GRT', '_GRB']) assert.ok(n in at, `${mesh.name}: ${n}`);
    const max = json.accessors[at._JNT].max;
    if (max) assert.ok(Math.max(...max) < mirrorBone(6), '右半身の番号だけ');
  }
});

test('重みの変わり方の目盛りが、データの作り方とシェーダーで同じ', () => {
  const py = readFileSync(new URL('../tools/avatar/weights.py', import.meta.url), 'utf8');
  assert.equal(Number(/^GRAD = ([\d.]+)/m.exec(py)?.[1]), GRAD);
  assert.equal(BONE_REST.length, BONES.length);
});
