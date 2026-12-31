// 骨で体を曲げる計算（src/avatar/skin.ts）と、フォーム用の体のデータ（form-body.glb）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { BONES, BONE_REST, FIX, GRAD, boneTable, fillBones, mirrorBone } from '../src/avatar/skin.ts';
import { FORM_LIST, loadMove } from '../src/forms/index.ts';
import { poseAt } from '../src/forms/motion.ts';
import { distanceTo, placed } from '../src/forms/gear.ts';
import { IDENTITY, qInv, qRot } from '../src/forms/math.ts';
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

test('休めの姿勢では、体のデータがそのままの形で W に来る（指だけは、寄せて力を抜いた形にするので、関節が少し動く）', () => {
  const t = tableOf(restFrame());
  BONES.forEach((name, i) => {
    const finger = /^(idx|mid|rng|lit|thu)/.test(name), v = finger ? model(BONE_REST[i]) : [0.1, 1.2, -0.05];
    near(moved(t, i, v), v.map((x, k) => x + MODEL_OFFSET[k]), finger ? 0.015 : 1e-6, name);
  });
});

test('どの関節も、決められた位置を中心に回る（補助の関節も、両どなりの骨から離れない）', () => {
  const { frame } = solve({ hips: [0, 0.42, -0.2], lean: 34, spine: 10, arms: { upper: [0.3, 0.6, 1], bend: 80, toward: [0, 1, 0], turn: 150, wrist: 20 }, legs: { sole: [0.17, 0, 0.04] } });
  const t = tableOf(frame), at = j => { const i = JOINTS.indexOf(j) * 3; return [...frame.p.subarray(i, i + 3)]; };
  for (const [bone, joint] of [['chest', 'chest'], ['sh1L', 'armL'], ['sh3R', 'armR'], ['armL', 'armL'], ['elb2R', 'foreR'], ['tw2L', 'foreL'], ['wr1R', 'handR'], ['handL', 'handL'], ['hip2L', 'thighL'], ['kne3R', 'shinR'], ['toesL', 'toesL']]) {
    near(moved(t, BONES.indexOf(bone), model(restOf(joint))), at(joint), 1e-4, bone);
  }
  // 肩甲骨は、鎖骨と一緒に動き、肩の中心で回る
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

/** 表の i 番の関節が、休めの向き v をどこへ向けるか */
const facing = (t, i, v) => { const a = moved(t, i, v), b = moved(t, i, [0, 0, 0]); return a.map((x, k) => x - b[k]); };
/** 向き a から b への、軸 n のまわりの角度（度） */
function around(a, b, n) {
  const dot = (p, q) => p.reduce((s, x, i) => s + x * q[i], 0), flat = v => { const d = dot(v, n); return v.map((x, i) => x - d * n[i]); }, p = flat(a), q = flat(b);
  return (Math.atan2(dot([p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], n), dot(p, q)) * 180) / Math.PI;
}

test('上腕のひねりは、肩で 0、肘へ向かって 1/4 ずつ増える。三角筋の付け根は回らない', () => {
  // 腕を下ろして、肘を曲げた前腕を、前（ひねりなしに近い）と、体の内側へ向ける
  const pose = toward => tableOf(solve({ ...stand, arms: { upper: [0.1, -1, 0], bend: 90, toward, turn: 90 } }).frame), front = pose([0, 0, 1]), inside = pose([-1, 0, 0.05]);
  const i = n => BONES.indexOf(n), bone = restOf('foreL').map((v, k) => v - restOf('armL')[k]), l = Math.hypot(...bone), axis = facing(front, i('armL'), bone.map(v => v / l));
  const turned = ['at0L', 'at1L', 'at2L', 'at3L', 'armL'].map(n => around(facing(front, i(n), [0, 0, 1]), facing(inside, i(n), [0, 0, 1]), axis));
  assert.ok(Math.abs(turned[4]) > 75, `腕の全体のひねり ${turned[4]}`);
  turned.forEach((v, k) => assert.ok(Math.abs(v - (turned[4] * k) / 4) < 1.5, `at${k}: ${turned}`));
  for (const n of ['sh1L', 'sh2L', 'sh3L']) assert.ok(Math.abs(around(facing(front, i(n), [0, 0, 1]), facing(inside, i(n), [0, 0, 1]), axis)) < 2, n);
});

test('どの種目でも、動きの途中で、肩と上腕の補助の関節がくるっと回らない', async () => {
  const names = ['scp', 'sh1', 'sh2', 'sh3', 'at0', 'at1', 'at2', 'at3', 'arm'].flatMap(n => [`${n}L`, `${n}R`]), ids = names.map(n => BONES.indexOf(n));
  for (const { id } of FORM_LIST) {
    const { at } = await loadMove(id);
    let before = null;
    for (let u = 0; u <= 1.0001; u += 0.02) {
      const t = tableOf(poseAt(at, Math.min(1, u)).rig.frame), now = ids.map(i => [...facing(t, i, [0, 0, 1]), ...facing(t, i, [1, 0, 0])]);
      if (before) now.forEach((v, k) => assert.ok(Math.hypot(...v.map((x, j) => x - before[k][j])) < 0.25, `${id} ${names[k]} u=${u.toFixed(2)}`));
      before = now;
    }
  }
});

test('補正の形の効き具合: 休めの姿勢で 0、腕をいっぱいに上げると 1 くらい、肘は曲げの角度に比例する。股と膝は、少し曲げただけでは 0 で、深くしゃがむと 1 くらい', () => {
  const on = (pose, name) => tableOf(pose)[BONES.indexOf(name) * 8 + 7], arms = a => solve({ ...stand, arms: { toward: [0, 0, 1], turn: 90, bend: 20, ...a } }).frame;
  assert.ok(on(restFrame(), 'clavL') < 0.06 && on(restFrame(), 'foreL') < 0.01);
  assert.ok(on(arms({ upper: [0.15, 1, 0.1] }), 'clavR') > 0.9);
  assert.ok(on(arms({ upper: [0.1, -1, -1] }), 'clavR') < 0.05, '腕を後ろへ引くときは、使わない');
  const bent = [60, 100, 140].map(bend => on(arms({ upper: [0.1, -1, 0], bend }), 'foreL'));
  assert.ok(bent[0] > 0.3 && bent[0] < bent[1] && bent[1] < bent[2] && bent[2] <= 1.1, `${bent}`);
  tableOf(arms({ upper: [0.15, 1, 0.1], bend: 120 })).forEach((v, k) => { if (k % 8 === 7 && !/^(clav|fore|thigh|shin)[LR]$/.test(BONES[(k - 7) / 8])) assert.equal(v, 0, BONES[(k - 7) / 8]); });
  for (const name of ['thighL', 'thighR', 'shinL', 'shinR']) {
    assert.equal(on(restFrame(), name), 0, `${name}: 立っているときの体は、変えない`);
    let before = 0;
    for (let down = 0; down <= 0.4601; down += 0.02) { const v = on(solve({ hips: [0, 0.88 - down, -0.44 * down], lean: 74 * down, arms: { upper: [0.1, -1, 0.2], bend: 20, toward: [0, 0, 1], turn: 90 }, legs: { sole: [0.17, 0, 0.04] } }).frame, name); assert.ok(v >= before - 1e-6 && v - before < 0.2, `${name} 腰を ${down.toFixed(2)}m 下げたとき ${before} → ${v}`); before = v; }
    assert.ok(before > 0.85 && before <= 1.1, `${name} しゃがみきったとき ${before}`);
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

test('握ると、4本の指が太さ 28mm の棒に巻きつき、親指が反対の側から回って、指の上に乗る', () => {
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
  assert.ok(place('thuCL').out - place('idxCL').out > 5 && place('thuCL').out < 32, `親指の先は、人差し指の外側で、離れすぎない ${JSON.stringify(place('thuCL'))}`);
});

test('力を抜いた手では、親指が人差し指のわきに添う（先どうしがくっついて、輪にならない）。手をつくと、親指は台の面まで開く', () => {
  const hand = close => {
    const rig = solve({ ...stand, arms: { upper: [0.12, -1, 0], bend: 10, toward: [0, 0, 1], turn: 90, close } }), t = tableOf(rig.frame), { palm } = rig.arm.L, wrist = rig.pos('handL');
    const at = name => moved(t, BONES.indexOf(name), model(BONE_REST[BONES.indexOf(name)])), away = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])) * 1000;
    return { tips: away(at('thuCL'), at('idxCL')), root: away(at('thuCL'), at('idxAL')), deep: at('thuCL').reduce((s, v, i) => s + (v - wrist[i]) * palm[i], 0) * 1000 };
  };
  for (const close of [0, 0.1, 0.3]) { const { tips, root } = hand(close); assert.ok(tips > 45 && root < 35, `${close}: 先どうし ${tips.toFixed(0)}mm・人差し指の付け根まで ${root.toFixed(0)}mm`); }
  assert.ok(hand(-0.2).deep < hand(0.3).deep - 5, '台についた親指は、手のひらの面に近い');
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
  for (const mesh of json.meshes) for (const n of ['POSITION', 'NORMAL', '_REG', '_WGT', '_JNT', '_BON', '_GRT', '_GRB', '_FIX', '_FXN']) assert.ok(n in mesh.primitives[0].attributes, `${mesh.name}: ${n}`);
});

test('フォーム用の体のデータ: 頂点は右半身と真ん中の関節にだけ付き、重みの合計は 1。おおわれた芯と、縁を光らせない皮ふに印がある', async () => {
  await MeshoptDecoder.ready;
  const used = new Set();
  for (const mesh of json.meshes) {
    const at = mesh.primitives[0].attributes, joints = values(at._JNT);
    values(at._BON).forEach((w, i) => { assert.equal(w[0] + w[1] + w[2] + w[3], 255, `${mesh.name} ${i}`); w.forEach((v, k) => { if (v) used.add(joints[i][k]); }); });
    // 補正の形: 肩の分は鎖骨、肘の分は前腕、皮ふの股と膝の分は太ももとすねの関節の動きで効く。補正のない頂点は、ずれも印も 0
    const change = values(at._FXN), drivers = [0, ...['clavR', 'foreR', ...(mesh.name === 'skin' ? ['thighR', 'shinR'] : [])].map(n => BONES.indexOf(n))], fixes = values(at._FIX);
    for (const n of drivers) assert.ok(fixes.some(d => d[3] === n) || (mesh.name === 'core' && n === BONES.indexOf('clavR')), `${mesh.name}: ${BONES[n]} の補正がある`);
    fixes.forEach((d, i) => { assert.ok(drivers.includes(d[3]), `${mesh.name} ${i}: ${d[3]}`); if (!d[3]) assert.deepEqual([...d, ...change[i]], [0, 0, 0, 0, 0, 0, 0, 0], `${mesh.name} ${i}`); });
    const melt = values(at._REG).map(r => r[3]), some = melt.filter(v => v > 0).length / melt.length;
    if (mesh.name === 'muscles') assert.ok(melt.includes(255) && some > 0.02 && some < 0.3, `首の上の端・手の中・手首でだけ、筋肉が芯に溶けこむ ${some}`);
    if (mesh.name === 'skin') assert.ok(melt.includes(255) && some > 0.01 && some < 0.3, `顔でだけ、皮ふの映りこみを弱める ${some}`);
    if (mesh.name === 'core') { const cover = values(at._REG).map(r => r[2]); assert.ok(cover.includes(0) && cover.includes(255), '見えている芯と、おおわれた芯'); }
    if (mesh.name === 'core') { const band = values(at._WGT).filter(w => w[2] > 200).length / joints.length; assert.ok(band > 0.01 && band < 0.15, `太ももの横・付け根・膝の皿だけ、明るくする印がある: ${band}`); }
    if (mesh.name === 'skin') { const rim = values(at._WGT).map(w => w[3]); assert.ok(rim.includes(0) && rim.filter(v => v === 255).length > rim.length * 0.9, '縁の光は、股とわきの端だけ 0、わきの切れ目のふちだけ弱い'); }
  }
  assert.deepEqual([...used].sort((a, b) => a - b).map(i => BONES[i]), BONES.slice(0, mirrorBone(6)), '右半身の関節を、すべて使う');
});

test('フォーム用の体のデータ: 正中の頂点は、肩の側の関節で動かない（腕を上げても、左右の僧帽筋の間が裂けない）', async () => {
  await MeshoptDecoder.ready;
  for (const { name, mesh, scale, translation } of json.nodes) {
    const at = json.meshes[mesh].primitives[0].attributes, joints = values(at._JNT), weights = values(at._BON);
    const middle = values(at.POSITION).map((p, i) => [i, new DataView(p.buffer, p.byteOffset).getInt16(0, true) / 32767 * scale[0] + translation[0]]).filter(([, x]) => Math.abs(x) < 0.002);
    assert.ok(middle.length > 50, `${name}: ${middle.length}`);
    // 股の補正の形も、正中では使わない（片脚だけを深く曲げても、股の正中が裂けない）
    const fix = values(at._FIX); for (const [i] of middle) assert.notEqual(fix[i][3], BONES.indexOf('thighR'), `${name} ${i}`);
    for (const [i] of middle) assert.ok(weights[i].reduce((s, w, k) => s + (/^(clav|scp|sh\d)/.test(BONES[joints[i][k]]) ? w : 0), 0) < 6, `${name} ${i}`);
  }
});

test('フォーム用の体のデータ: 大臀筋は、股の下からお尻の割れ目の上まで、正中を少しだけ越えて左右で重なる（前に倒れても、間が逆さの V 字の穴にならない）', async () => {
  await MeshoptDecoder.ready;
  for (const { name, mesh, scale, translation } of json.nodes) {
    const at = json.meshes[mesh].primitives[0].attributes, id = values(at._REG).map(r => r[2]);
    const over = values(at.POSITION).map((p, i) => { const v = new DataView(p.buffer, p.byteOffset); return { id: id[i], x: v.getInt16(0, true) / 32767 * scale[0] + translation[0], y: v.getInt16(2, true) / 32767 * scale[1] + translation[1] }; }).filter(v => v.x > 0.0007); // これより小さいずれは、src/avatar/body.ts の mirror が 0 にそろえる
    if (name !== 'muscles') { assert.equal(over.length, 0, name); continue; }
    assert.ok(over.length > 30 && over.every(v => v.x < 0.0012 && v.id === over[0].id), `${over.length}`);
    const y = over.map(v => v.y), height = Math.max(...y) - Math.min(...y);
    assert.ok(height > 0.035, `重なる高さ ${(height * 1000).toFixed(0)}mm`);
  }
});

test('座る種目では、本物の皮ふのお尻が、座面から 9mm 以内にある（check.ts の球には、股の皮ふを筋肉へ寄せる補正が入っていないので、ここで見る）', async () => {
  await MeshoptDecoder.ready;
  const { mesh, scale, translation } = json.nodes.find(n => n.name === 'skin'), at = json.meshes[mesh].primitives[0].attributes, [joints, weights, fixes] = [at._JNT, at._BON, at._FIX].map(values);
  const hips = values(at.POSITION).map((p, i) => { const v = new DataView(p.buffer, p.byteOffset); return { i, p: [0, 2, 4].map((o, k) => v.getInt16(o, true) / 32767 * scale[k] + translation[k]) }; }).filter(({ p: [x, y, z] }) => x > -0.19 && y > 0.64 && y < 1 && z < 0.06);
  // src/avatar/skin.ts の bend と同じ: 関節ごとに動かした点を重みで混ぜ、補正の形は、混ぜた回転で回して足す
  const bend = (t, { i, p }) => {
    const out = [0, 0, 0], first = t.subarray(joints[i][0] * 8, joints[i][0] * 8 + 4), turn = [0, 0, 0, 0];
    joints[i].forEach((j, k) => { const w = weights[i][k] / 255, q = t.subarray(j * 8, j * 8 + 4), sign = q.reduce((s, v, n) => s + v * first[n], 0) < 0 ? -w : w; moved(t, j, p).forEach((v, n) => { out[n] += w * v; }); q.forEach((v, n) => { turn[n] += sign * v; }); });
    const l = Math.hypot(...turn), push = qRot(turn.map(v => v / l), [...new Int8Array(fixes[i].buffer, fixes[i].byteOffset, 3)].map(v => v / 127 * FIX * t[fixes[i][3] * 8 + 7]));
    return fixes[i][3] ? out.map((v, n) => v + push[n]) : out;
  };
  const flat = p => p.shape === 'box' && Math.abs(qRot(qInv(p.q ?? IDENTITY), [0, 1, 0])[p.size.indexOf(Math.min(...p.size))]) > 0.7, gaps = {};
  for (const { id } of FORM_LIST) for (const u of [0, 1]) {
    const { rig, gear, scene } = poseAt((await loadMove(id)).at, u), on = scene.touch?.find(t => t.part === 'hips'), seats = gear.filter(g => g.name === on?.gear).flatMap(placed).filter(flat);
    if (seats.length) { const t = tableOf(rig.frame); gaps[`${id} ${u}`] = Math.min(...hips.map(v => { const p = bend(t, v); return Math.min(...seats.map(s => distanceTo(s, p))); })) * 1000; }
  }
  assert.ok(Object.keys(gaps).length >= 20, `座る・寝る種目: ${Object.keys(gaps)}`);
  for (const [name, gap] of Object.entries(gaps)) assert.ok(gap < 9 && gap > -20, `${name}: 座面とのすき間 ${gap.toFixed(1)}mm`);
});

test('重みの変わり方と、補正の形の目盛りが、データの作り方とシェーダーで同じ', () => {
  const py = readFileSync(new URL('../tools/avatar/weights.py', import.meta.url), 'utf8');
  assert.equal(Number(/^GRAD = ([\d.]+)/m.exec(py)?.[1]), GRAD);
  assert.equal(Number(/^FIX = ([\d.]+)/m.exec(py)?.[1]), FIX);
  assert.equal(BONE_REST.length, BONES.length);
});
