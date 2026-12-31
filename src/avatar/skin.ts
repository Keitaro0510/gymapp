// 骨で体を曲げる計算（three を読まない）。RigFrame（src/forms/skeleton.ts）を受け取り、頂点シェーダーに渡す表にする。
//
// 1つの関節で大きく曲げると、内側がつぶれ、ひねった所がくびれる。そこで、肩・肘・股・膝・前腕は、
// 両どなりの骨の間を細かく分けた補助の関節を、ここで計算してはさむ（RigFrame の sh・elb・hipj・kne は使わない）。
// 頂点がどの関節に付くかは、体のデータ（form-body.glb）の _JNT（番号）と _BON（重み）に入っている
import { CENTER_JOINTS, JOINTS, MODEL_OFFSET, restOf } from '../forms/skeleton.ts';
import type { JointName, RigFrame, Vec3 } from '../forms/skeleton.ts';

const CENTER = CENTER_JOINTS.length;
/** 片側の関節。sh・elb・hip・kne の 1〜3 は、両どなりの骨の間を4つに分けた所。tw1〜3 は前腕のひねりの 1/4・2/4・3/4、wr1 はひねりだけ、wr2 は手首の曲げの半分 */
const SIDE = [
  'clav', 'sh1', 'sh2', 'sh3', 'arm', 'elb1', 'elb2', 'elb3', 'fore', 'tw1', 'tw2', 'tw3', 'wr1', 'wr2', 'hand', 'fingA', 'fingB', 'thumb',
  'hip1', 'hip2', 'hip3', 'thigh', 'kne1', 'kne2', 'kne3', 'shin', 'foot', 'toes',
] as const;
type Side = typeof SIDE[number];
/** 頂点の持つ番号の並び。体のデータは右半身だけなので、中央 → 右 → 左 */
export const BONES: readonly string[] = [...CENTER_JOINTS, ...SIDE.map(s => `${s}R`), ...SIDE.map(s => `${s}L`)];
/** 右の番号 → 左の番号（真ん中の関節は同じ） */
export const mirrorBone = (i: number): number => (i < CENTER ? i : i + SIDE.length);

/** 補助の関節が、どの関節の位置で回るか */
const PIVOT: Partial<Record<Side, string>> = {
  sh1: 'arm', sh2: 'arm', sh3: 'arm', elb1: 'fore', elb2: 'fore', elb3: 'fore', tw1: 'fore', tw2: 'fore', tw3: 'fore', wr1: 'hand', wr2: 'hand',
  hip1: 'thigh', hip2: 'thigh', hip3: 'thigh', kne1: 'shin', kne2: 'shin', kne3: 'shin',
};
const pivotOf = (bone: string): JointName => {
  const side = PIVOT[bone.slice(0, -1) as Side];
  return (side ? side + bone.slice(-1) : bone) as JointName;
};
/** それぞれの関節の、休めの姿勢での位置（W） */
export const BONE_REST: readonly Vec3[] = BONES.map(b => restOf(pivotOf(b)));

type Q = [number, number, number, number];
const mul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const inv = (q: Q): Q => [-q[0], -q[1], -q[2], q[3]];
const about = (axis: Vec3, angle: number): Q => { const s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; };
/** 回転 q の、k 倍（0〜1）。q の符号のまま（180度をこえる回転は、そのままの向きに回る） */
function part(q: Q, k: number): Q {
  const v = Math.hypot(q[0], q[1], q[2]);
  if (v < 1e-7) return [0, 0, 0, 1];
  const half = Math.atan2(v, q[3]) * k, s = Math.sin(half) / v;
  return [q[0] * s, q[1] * s, q[2] * s, Math.cos(half)];
}
const near = (q: Q): Q => (q[3] < 0 ? [-q[0], -q[1], -q[2], -q[3]] : q);

const J = new Map(JOINTS.map((j, i) => [j, i]));
const B = new Map(BONES.map((b, i) => [b, i]));
const unit = (a: Vec3, b: Vec3): Vec3 => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, l = Math.hypot(...d); return [d[0] / l, d[1] / l, d[2] / l]; };

/** 関節ごとに、回転（x,y,z,w）と移動（x,y,z,0）の8つずつ。体のデータの点 v は、回転(v)＋移動 に動く（結果は W） */
export const boneTable = (): Float32Array => new Float32Array(BONES.length * 8);

const plain = [...CENTER_JOINTS, ...(['R', 'L'] as const).flatMap(s => (['clav', 'arm', 'fore', 'hand', 'fingA', 'fingB', 'thumb', 'thigh', 'shin', 'foot', 'toes'] as const).map(n => `${n}${s}` as const))].map(n => ({ from: J.get(n)!, to: B.get(n)! }));
const sides = (['R', 'L'] as const).map(s => {
  const j = (n: string) => J.get(`${n}${s}` as JointName)!, b = (n: Side) => B.get(n + s)!;
  return {
    // 腕は、体の前か横を通って上がる（後ろは通らない）。真上のあたりで、補間の向きが裏返らないように
    up: [-0.7, 0, s === 'R' ? -0.7 : 0.7] as Vec3,
    axis: unit(restOf(`fore${s}`), restOf(`hand${s}`)),
    j: { clav: j('clav'), arm: j('arm'), fore: j('fore'), twist: j('twist'), hand: j('hand'), thigh: j('thigh'), shin: j('shin') },
    sh: [b('sh1'), b('sh2'), b('sh3')], elb: [b('elb1'), b('elb2'), b('elb3')], tw: [b('tw1'), b('tw2'), b('tw3'), b('wr1')], wr2: b('wr2'), hip: [b('hip1'), b('hip2'), b('hip3')], kne: [b('kne1'), b('kne2'), b('kne3')],
  };
});
const PELVIS = J.get('pelvis')!;
/** 体のデータの座標での、関節の位置 */
const AT = BONE_REST.map(([x, y, z]) => [x - MODEL_OFFSET[0], y - MODEL_OFFSET[1], z - MODEL_OFFSET[2]] as const);

/** RigFrame から、シェーダーに渡す表を作る */
export function fillBones({ p, q }: RigFrame, out: Float32Array): void {
  const turn = (i: number): Q => [q[i * 4]!, q[i * 4 + 1]!, q[i * 4 + 2]!, q[i * 4 + 3]!];
  /** 関節 bone を、回転 r・位置は関節 from（そこを中心に回る）で */
  const put = (bone: number, r: Q, from: number): void => {
    const [x, y, z] = AT[bone]!, [a, b, c, w] = r, o = bone * 8;
    // 移動 = 位置 − 回転（休めの位置）
    const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
    out[o] = a; out[o + 1] = b; out[o + 2] = c; out[o + 3] = w;
    out[o + 4] = p[from * 3]! - (x + w * tx + b * tz - c * ty);
    out[o + 5] = p[from * 3 + 1]! - (y + w * ty + c * tx - a * tz);
    out[o + 6] = p[from * 3 + 2]! - (z + w * tz + a * ty - b * tx);
    out[o + 7] = 0;
  };
  for (const { from, to } of plain) put(to, turn(from), from);
  for (const { j, up, axis, sh, elb, tw, wr2, hip, kne } of sides) {
    const clav = turn(j.clav), arm = turn(j.arm), fore = turn(j.fore), hand = turn(j.hand), pelvis = turn(PELVIS), thigh = turn(j.thigh), shin = turn(j.shin);
    const between = (bones: readonly number[], a: Q, rel: Q, from: number): void => bones.forEach((bone, i) => put(bone, mul(a, part(rel, (i + 1) / 4)), from));
    let rel = mul(inv(clav), arm);
    if (rel[3] + rel[0] * up[0] + rel[2] * up[2] < 0) rel = [-rel[0], -rel[1], -rel[2], -rel[3]];
    between(sh, clav, rel, j.arm);
    between(elb, arm, near(mul(inv(arm), fore)), j.fore);
    between(hip, pelvis, near(mul(inv(pelvis), thigh)), j.thigh);
    between(kne, thigh, near(mul(inv(thigh), shin)), j.shin);
    // 前腕のひねり。手までの分は180度をこえることがあるので、半分だけひねった twist から数える
    const t = near(mul(inv(fore), turn(j.twist))), half = 2 * Math.atan2(t[0] * axis[0] + t[1] * axis[1] + t[2] * axis[2], t[3]);
    tw.forEach((bone, i) => put(bone, mul(fore, about(axis, (half * (i + 1)) / 2)), i < 3 ? j.fore : j.hand));
    const full = mul(fore, about(axis, half * 2));
    put(wr2, mul(full, part(near(mul(inv(full), hand)), 0.5)), j.hand);
  }
}

/** _GRT・_GRB の1あたりの、重みの変わり方（1m あたり）。tools/avatar/weights.py の GRAD と同じ */
export const GRAD = 60;

/**
 * 頂点シェーダーの、曲げる部分。bend(点, 法線) を呼ぶと、休めの姿勢の点が、いまの形の W の点になる。
 * わきや股のように大きく伸びる所では、法線を骨と一緒に回すだけだと、面の向きとずれて不自然に光る。
 * そこで、面に沿った2つの向き（接線）が、重みの変わり方（_grt・_grb）も入れてどう動くかを計算し、その2つから法線を作る
 */
export const SKIN_GLSL = /* glsl */`
uniform vec4 uBone[${BONES.length * 2}];
attribute vec4 _jnt;
attribute vec4 _bon;
attribute vec4 _grt;
attribute vec4 _grb;
vec3 spin(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void bend(inout vec3 p, inout vec3 n) {
  float s = n.z >= 0.0 ? 1.0 : -1.0, k = -1.0 / (s + n.z), m = n.x * n.y * k;
  vec3 t = vec3(1.0 + s * n.x * n.x * k, s * m, -s * n.x), b = vec3(m, s + n.y * n.y * k, -n.y);
  vec3 x[4], at = vec3(0.0), tt = vec3(0.0), bb = vec3(0.0), nn = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    int j = int(_jnt[i] + 0.5) * 2;
    vec4 q = uBone[j];
    float w = _bon[i];
    x[i] = spin(q, p) + uBone[j + 1].xyz;
    at += w * x[i]; tt += w * spin(q, t); bb += w * spin(q, b); nn += w * spin(q, n);
  }
  for (int i = 0; i < 4; i++) { vec3 d = (x[i] - at) * ${GRAD.toFixed(1)}; tt += _grt[i] * d; bb += _grb[i] * d; }
  vec3 c = cross(tt, bb);
  float l = length(c);
  p = at; n = l > 1e-5 ? c / l : nn;
}
`;
