// 骨で体を曲げる計算（src/avatar/skin.ts）と、フォーム用の体のデータ（form-body.glb）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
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
  // 肩甲骨の内側のへりは、鎖骨と一緒に動き、そこを中心に回る
  const edge = model(BONE_REST[BONES.indexOf('scpL')]);
  near(moved(t, BONES.indexOf('scpL'), edge), moved(t, BONES.indexOf('clavL'), edge), 1e-4, 'scpL');
  // 前腕のひねりは、手首の側でも前腕の軸からずれない
  near(moved(t, BONES.indexOf('tw3L'), model(restOf('handL'))), at('handL'), 1e-4, 'tw3L の手首');
});

const crouch = lean => tableOf(solve({ hips: [0, 0.42, -0.2], lean, arms: { upper: [0.1, -1, 0.2], bend: 20, toward: [0, 0, 1], turn: 90 }, legs: { sole: [0.17, 0, 0.04] } }).frame);
/** 骨盤から見た、太ももの曲がり（度） */
const flexion = (t, side) => { const top = model(restOf(`thigh${side}`)), dir = (bone, d) => { const a = moved(t, BONES.indexOf(bone), top); return moved(t, BONES.indexOf(bone), top.map((v, k) => v + d[k])).map((v, k) => v - a[k]); }, dot = (a, b) => a.reduce((x, v, k) => x + v * b[k], 0), down = dir(`thigh${side}`, [0, -1, 0]); return (Math.atan2(dot(down, dir('pelvis', [0, 0, 1])), dot(down, dir('pelvis', [0, -1, 0]))) * 180) / Math.PI; };

test('股を曲げても、脚の付け根の筋肉が付く所（asis・pubis・isch）は骨盤から離れず、太ももと同じ向きに回る', () => {
  const t = crouch(0);
  assert.ok(flexion(t, 'R') > 70 && flexion(t, 'R') < 95, `曲がり ${flexion(t, 'R')}`);
  for (const side of ['R', 'L']) for (const name of ['asis', 'pubis', 'isch']) {
    const i = BONES.indexOf(name + side), at = model(BONE_REST[i]), low = at.map((v, k) => v - (k === 1 ? 0.3 : 0));
    near(moved(t, i, at), moved(t, BONES.indexOf('pelvis'), at), 1e-4, name + side);
    const turn = b => { const a = moved(t, BONES.indexOf(b), at); return moved(t, BONES.indexOf(b), low).map((v, k) => v - a[k]); };
    near(turn(name + side), turn(`thigh${side}`), 1e-4, `${name}${side} の向き`);
  }
});

test('股をいっぱいに曲げても、付け根がくびれない（骨盤の前の角と座骨を、太ももの骨から離しておく）', () => {
  const list = ['asisR', 'ischR', 'asisL', 'ischL']; let before = null, deepest = 0;
  for (let lean = 0; lean <= 44; lean += 1) {
    const t = crouch(lean), now = list.map(name => moved(t, BONES.indexOf(name), model(BONE_REST[BONES.indexOf(name)])));
    const thick = ['R', 'L'].map(side => { const top = model(restOf(`thigh${side}`)), i = BONES.indexOf(`thigh${side}`), a = moved(t, i, top), front = moved(t, i, [top[0], top[1], top[2] + 1]).map((v, k) => v - a[k]), k = side === 'R' ? 0 : 2; return front.reduce((x, v, n) => x + v * (now[k][n] - now[k + 1][n]), 0); });
    for (const v of thick) assert.ok(v > 0.08, `${lean}度たおしたとき、付け根の厚み ${(v * 1000).toFixed(0)}mm`);
    if (before) now.forEach((v, k) => near(v, before[k], 0.012, `${list[k]} ${lean}度`));
    before = now; deepest = Math.max(deepest, flexion(t, 'R'));
  }
  assert.ok(deepest > 130, `いちばん深い曲がり ${deepest}`);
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

test('握ると、4本の指が太さ 28mm の棒に巻きつき、親指が反対の側から押さえる', () => {
  const rig = solve({ ...stand, arms: { upper: [1, 0.2, 0.3], bend: 70, toward: [0, 1, 0], turn: 120, close: 1 } });
  const t = tableOf(rig.frame), { grip, thumb: axis, palm } = rig.arm.L, dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const ahead = [axis[1] * palm[2] - axis[2] * palm[1], axis[2] * palm[0] - axis[0] * palm[2], axis[0] * palm[1] - axis[1] * palm[0]]; // 指の付け根から、指の方
  /** 関節の場所（mm）: 棒の軸からの遠さ・棒のどちら側か（手のひらから離れる向きと、指の方が＋） */
  const place = name => {
    const i = BONES.indexOf(name), d = moved(t, i, model(BONE_REST[i])).map((v, k) => (v - grip[k]) * 1000);
    return { far: Math.hypot(dot(d, palm), dot(d, ahead)), out: dot(d, palm), ahead: dot(d, ahead) };
  };
  for (const f of ['idx', 'mid', 'rng', 'lit']) {
    const middle = place(`${f}BL`), tip = place(`${f}CL`);
    // 棒の面は軸から 14mm。指の骨は、そこから指の厚みの半分くらい外にある
    assert.ok(middle.far > 22 && middle.far < 34 && middle.ahead > 20, `${f} の真ん中 ${JSON.stringify(middle)}`);
    assert.ok(tip.far > 18 && tip.far < 27 && tip.out > 8, `${f} の先 ${JSON.stringify(tip)}`);
  }
  assert.ok(place('thuBL').ahead < -20 && place('thuCL').ahead < -10, '親指は、反対の側');
});

test('左右対称の姿勢では、左の関節が右の関節の鏡になる', () => {
  const t = tableOf(solve({ ...stand, arms: { upper: [1, 0.2, 0.3], bend: 70, toward: [0, 1, 0], turn: 120 } }).frame);
  for (let i = 0; i < mirrorBone(6); i++) {
    const [x, y, z] = moved(t, i, [-0.12, 1.1, 0.03]);
    near(moved(t, mirrorBone(i), [0.12, 1.1, 0.03]), [-x, y, z], 1e-4, BONES[i]);
  }
});

const glb = readFileSync(new URL('../src/avatar/form-body.glb', import.meta.url));
const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')), bin = glb.subarray(28 + glb.readUInt32LE(12));
/** 圧縮をほどいて、頂点ごとの4つの値を読む */
function values(accessor) {
  const { bufferView, byteOffset = 0, count } = json.accessors[accessor], z = json.bufferViews[bufferView].extensions.EXT_meshopt_compression, from = z.byteOffset ?? 0;
  const out = new Uint8Array(z.count * z.byteStride);
  MeshoptDecoder.decodeGltfBuffer(out, z.count, z.byteStride, bin.subarray(from, from + z.byteLength), z.mode, z.filter);
  return Array.from({ length: count }, (_, i) => out.subarray(i * z.byteStride + byteOffset, i * z.byteStride + byteOffset + 4));
}
test('フォーム用の体のデータ: 1.2MB・15万三角形まで。骨の番号・重み・重みの変わり方がある', () => {
  assert.ok(glb.length <= 1.2 * 1024 * 1024, `${glb.length} バイト`);
  assert.deepEqual(json.nodes.map(n => n.name).sort(), ['core', 'muscles', 'skin']);
  assert.ok(json.meshes.reduce((s, m) => s + json.accessors[m.primitives[0].indices].count / 3, 0) * 2 <= 150000);
  for (const mesh of json.meshes) for (const n of ['POSITION', 'NORMAL', '_REG', '_WGT', '_JNT', '_BON', '_GRT', '_GRB']) assert.ok(n in mesh.primitives[0].attributes, `${mesh.name}: ${n}`);
});

test('フォーム用の体のデータ: 頂点は右半身と真ん中の関節にだけ付き、重みの合計は 1。おおわれた芯と、縁を光らせない皮ふに印がある', async () => {
  await MeshoptDecoder.ready;
  const used = new Set();
  for (const mesh of json.meshes) {
    const at = mesh.primitives[0].attributes, joints = values(at._JNT);
    values(at._BON).forEach((w, i) => { assert.equal(w[0] + w[1] + w[2] + w[3], 255, `${mesh.name} ${i}`); w.forEach((v, k) => { if (v) used.add(joints[i][k]); }); });
    if (mesh.name === 'core') { const cover = values(at._REG).map(r => r[2]); assert.ok(cover.includes(0) && cover.includes(255), '見えている芯と、おおわれた芯'); }
    if (mesh.name === 'core') { const band = values(at._WGT).filter(w => w[2] > 200).length / joints.length; assert.ok(band > 0.01 && band < 0.15, `太ももの横・付け根・膝の皿だけ、明るくする印がある: ${band}`); }
    if (mesh.name === 'skin') { const rim = values(at._WGT).map(w => w[3]); assert.ok(rim.includes(0) && rim.filter(v => v === 255).length > rim.length * 0.95, '股とわきの端だけ、縁の光が 0'); }
  }
  assert.deepEqual([...used].sort((a, b) => a - b).map(i => BONES[i]), BONES.slice(0, mirrorBone(6)), '右半身の関節を、すべて使う');
});

test('重みの変わり方の目盛りが、データの作り方とシェーダーで同じ', () => {
  const py = readFileSync(new URL('../tools/avatar/weights.py', import.meta.url), 'utf8');
  assert.equal(Number(/^GRAD = ([\d.]+)/m.exec(py)?.[1]), GRAD);
  assert.equal(BONE_REST.length, BONES.length);
});
