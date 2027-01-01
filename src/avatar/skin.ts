// 骨で体を曲げる計算（three を読まない）。RigFrame（src/forms/skeleton.ts）を受け取り、頂点シェーダーに渡す表にする。
//
// 1つの関節で大きく曲げると、内側がつぶれ、ひねった所がくびれる。そこで、肩・肘・股・膝・前腕は、
// 両どなりの骨の間を細かく分けた補助の関節を、ここで計算してはさむ（RigFrame の sh・elb・hipj・kne は使わない）。
// 指は、RigFrame では4本まとめて1つなので、曲げの大きさだけを受け取り、1本ずつの関節で曲げる。
// 頂点がどの関節に付くかは、体のデータ（form-body.glb）の _JNT（番号）と _BON（重み）に入っている
import { CENTER_JOINTS, JOINTS, MODEL_OFFSET, REST_AXES, restOf } from '../forms/skeleton.ts';
import type { JointName, RigFrame, Vec3 } from '../forms/skeleton.ts';

const CENTER = CENTER_JOINTS.length;
/**
 * 片側の関節。sh・elb・hip・kne の 1〜3 は、両どなりの骨の間を4つに分けた所。scp は、鎖骨と一緒に動いたうえで、腕を上げるほど上へ回る肩甲骨。tw1〜3 は前腕のひねりの 1/4・2/4・3/4、wr1 はひねりだけ、wr2 は手首の曲げの半分。
 * at0〜3 は、上腕の向きだけを合わせて、骨の軸まわりのひねりを 0・1/4・2/4・3/4 にした所（三角筋は鎖骨と肩甲骨から出ているので、腕をひねっても付け根は回らない。sh1〜3 も、ひねりを入れない）。
 * 指は、人差し指 idx・中指 mid・薬指 rng・小指 lit・親指 thu の、付け根 A・真ん中 B・先 C。
 * asis・pubis・isch は、太ももの筋肉が付く骨盤の3か所（ANCHOR）で、場所は骨盤と、向きは太ももと一緒に動く
 */
const SIDE = [
  'clav', 'scp', 'sh1', 'sh2', 'sh3', 'at0', 'at1', 'at2', 'at3', 'arm', 'elb1', 'elb2', 'elb3', 'fore', 'tw1', 'tw2', 'tw3', 'wr1', 'wr2', 'hand',
  'idxA', 'idxB', 'idxC', 'midA', 'midB', 'midC', 'rngA', 'rngB', 'rngC', 'litA', 'litB', 'litC', 'thuA', 'thuB', 'thuC',
  'hip1', 'hip2', 'hip3', 'thigh', 'kne1', 'kne2', 'kne3', 'shin', 'foot', 'toes', 'asis', 'pubis', 'isch',
] as const;
type Side = typeof SIDE[number];
/** 頂点の持つ番号の並び。体のデータは右半身だけなので、中央 → 右 → 左 */
export const BONES: readonly string[] = [...CENTER_JOINTS, ...SIDE.map(s => `${s}R`), ...SIDE.map(s => `${s}L`)];
/**
 * 腕を角度 e（度。真下が 0）まで上げたとき、肩甲骨が、鎖骨よりさらに上へ回る角度（ラジアン）。本当の体では、腕を真上に上げると、肩甲骨は 55度ほど上へ回る。
 * src/forms/rig.ts の clav（鎖骨と肩甲骨をまとめた関節）は、すくめた肩に見えないように 40度までなので、残りを足す
 */
const bladeTurn = (e: number): number => (16 * Math.PI / 180) * Math.sin((Math.PI / 2) * Math.min(1, Math.max(0, (e - 30) / 110)));
/**
 * 骨盤の前の角の下（鼠径部の外の端）・恥骨・座骨の場所（左。W）。股関節を曲げると、太ももから見て、前の2つは膝の方へ、座骨は膝と反対の方へ動く。
 * 太ももの筋肉と皮ふを、上の端はこの関節に、膝へ近づくほど太ももの骨に付けると、付け根で折りたたまれずに、全体で均等に縮む・のびる（tools/avatar/weights.py の hips）
 */
const ANCHOR = { asis: [0.125, 0.954, 0.06], pubis: [0.026, 0.877, 0.052], isch: [0.048, 0.84, -0.037] } as const satisfies Partial<Record<Side, Vec3>>;
/** 右の番号 → 左の番号（真ん中の関節は同じ） */
export const mirrorBone = (i: number): number => (i < CENTER ? i : i + SIDE.length);

/** 補助の関節が、どの関節の位置で回るか */
const PIVOT: Partial<Record<Side, string>> = {
  scp: 'arm', sh1: 'arm', sh2: 'arm', sh3: 'arm', at0: 'arm', at1: 'arm', at2: 'arm', at3: 'arm', elb1: 'fore', elb2: 'fore', elb3: 'fore', tw1: 'fore', tw2: 'fore', tw3: 'fore', wr1: 'hand', wr2: 'hand',
  thuA: 'thumb', hip1: 'thigh', hip2: 'thigh', hip3: 'thigh', kne1: 'shin', kne2: 'shin', kne3: 'shin',
};
/**
 * 指。at は関節の位置（付け根・真ん中・先。休めの姿勢の W、左手）。ほかの数は、RigFrame の指の曲げの何倍動くか:
 * bend は曲げ（付け根は fingA の、真ん中と先は fingB の何倍か）、shut は開いた指を寄せる分（fingB の何倍か。＋で親指の側へ）。
 * 太さ 28mm の棒に、指ごとの長さで巻きつく角度から決めた
 */
const FINGERS: readonly { name: 'idx' | 'mid' | 'rng' | 'lit'; at: readonly [Vec3, Vec3, Vec3]; bend: Vec3; shut: number }[] = [
  { name: 'idx', at: [[0.2867, 0.7992, 0.0602], [0.2989, 0.7662, 0.0761], [0.3053, 0.7508, 0.0927]], bend: [1.12, 0.74, 0.29], shut: -0.16 },
  { name: 'mid', at: [[0.2661, 0.8007, 0.06], [0.2716, 0.7635, 0.083], [0.2751, 0.7416, 0.1012]], bend: [1, 1, 0.2], shut: -0.05 },
  { name: 'rng', at: [[0.247, 0.8055, 0.0606], [0.2488, 0.7699, 0.0816], [0.2512, 0.7491, 0.1011]], bend: [0.83, 0.88, 0.23], shut: 0 },
  { name: 'lit', at: [[0.2298, 0.8121, 0.0628], [0.2257, 0.7825, 0.0784], [0.2227, 0.7662, 0.0916]], bend: [0.63, 0.71, 0.45], shut: 0.08 },
];
/**
 * 親指（付け根・真ん中・先）。at は関節の位置（付け根は、RigFrame の thumb）。loose は、力を抜いて人差し指のわきに添えた形、fist は、棒を握った4本の指を上から押さえる形、flat は、手をついた面に平らに開いた形。
 * どれも、1つ手前の骨から見た、休めの姿勢からの回転（軸 × 角度。ラジアン。W。左手）。握り具合（close）が FLAT 以下で flat、0 から LOOSE までは loose、1 で fist
 */
const THUMB: readonly { name: 'thuA' | 'thuB' | 'thuC'; at?: Vec3; loose: Vec3; fist: Vec3; flat: Vec3 }[] = [
  { name: 'thuA', loose: [0.082, -0.03, -0.163], fist: [-0.137, -0.279, -0.208], flat: [0.165, 0.103, -0.089] },
  { name: 'thuB', at: [0.3039, 0.8425, 0.0697], loose: [0.019, 0.018, 0.015], fist: [-0.722, -0.284, 0.108], flat: [0.015, 0.096, 0.158] },
  { name: 'thuC', at: [0.3151, 0.819, 0.0828], loose: [-0.085, -0.063, -0.09], fist: [0.542, -0.192, -0.935], flat: [-0.086, 0.006, 0.086] },
];
/** FIST は、棒を握ったときの fingB の曲げ（src/forms/rig.ts の FINGER_B）。GATHER は、開いた手でも指を寄せておく分（握ったときの何倍か） */
const FIST = 83 * Math.PI / 180, FLAT = -0.2, LOOSE = 0.3, GATHER = 1;
const digits = new Map<string, Vec3>([...FINGERS.flatMap(f => f.at.map((at, i) => [f.name + 'ABC'[i]!, at] as const)), ...THUMB.flatMap(t => (t.at ? [[t.name, t.at] as const] : [])), ...Object.entries(ANCHOR)]);
/** それぞれの関節の、休めの姿勢での位置（W） */
export const BONE_REST: readonly Vec3[] = BONES.map((bone, i) => {
  if (i < CENTER) return restOf(bone as JointName);
  const name = bone.slice(0, -1) as Side, side = bone.slice(-1), at = digits.get(name);
  return at ? [side === 'R' ? -at[0] : at[0], at[1], at[2]] : restOf(`${PIVOT[name] ?? name}${side}` as JointName);
});

type Q = [number, number, number, number];
const mul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const inv = (q: Q): Q => [-q[0], -q[1], -q[2], q[3]];
const about = (axis: Vec3, angle: number): Q => { const s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; };
const ease = (k: number): number => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); };
const mix = ([a, b, c]: Vec3, [x, y, z]: Vec3, k: number): Vec3 => [a + (x - a) * k, b + (y - b) * k, c + (z - c) * k];
/** 軸 × 角度 で書いた回転 */
const turnBy = (v: Vec3): Q => { const a = Math.hypot(...v); return a < 1e-6 ? [0, 0, 0, 1] : about([v[0] / a, v[1] / a, v[2] / a], a); };
/** 回転 q の、k 倍（0〜1）。q の符号のまま（180度をこえる回転は、そのままの向きに回る） */
function part(q: Q, k: number): Q {
  const v = Math.hypot(q[0], q[1], q[2]);
  if (v < 1e-7) return [0, 0, 0, 1];
  const half = Math.atan2(v, q[3]) * k, s = Math.sin(half) / v;
  return [q[0] * s, q[1] * s, q[2] * s, Math.cos(half)];
}
const near = (q: Q): Q => (q[3] < 0 ? [-q[0], -q[1], -q[2], -q[3]] : q);
/** 軸 axis のまわりに、どれだけ回っているか */
const angleOf = (q: Q, axis: Vec3): number => 2 * Math.atan2(q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2], q[3]);
const rot = ([a, b, c, w]: Q, [x, y, z]: Vec3): Vec3 => {
  const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  return [x + w * tx + b * tz - c * ty, y + w * ty + c * tx - a * tz, z + w * tz + a * ty - b * tx];
};
/** 向き a を b へ向ける、いちばん小さい回転（長さ1どうし。ちょうど反対の向きでは決まらない） */
function arc([x, y, z]: Vec3, [a, b, c]: Vec3): Q {
  const q: Q = [y * c - z * b, z * a - x * c, x * b - y * a, 1 + x * a + y * b + z * c], l = Math.hypot(...q);
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
/** 左右を入れかえた回転 */
const flip = (q: Q): Q => [q[0], -q[1], -q[2], q[3]];

const J = new Map(JOINTS.map((j, i) => [j, i]));
const B = new Map(BONES.map((b, i) => [b, i]));
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (v: Vec3): Vec3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const ACROSS = unit(REST_AXES.handAcross), PALM = unit(REST_AXES.handPalm);

/**
 * 補正の形の、腕の上がりによる効き具合（0〜1）。out・up・ahead は、鎖骨から見た上腕の向き（外・上・前が＋）。
 * 姿勢ごとに、お手本（tools/avatar/soft.py）にいちばん近くなる強さを求めて、式に当てはめた。真下で 0、いっぱいに上げて 1。体の後ろや内側へ引くと弱まる
 */
const raised = (out: number, up: number, ahead: number): number => Math.min(1.1, Math.max(0, 0.57 * (1 + up) - 0.27 * Math.max(0, -ahead) - 0.22 * Math.max(0, -out)));

/** 肘の補正の形は、休めの姿勢からの曲げの角度に比例して効かせる。この角度（ラジアン）で 1 */
const FOLD = (130 * Math.PI) / 180;
/**
 * 股と膝の補正の形（皮ふを、離れた筋肉へ寄せる分）の効き具合。angle は曲げの角度（ラジアン）。立っているとき（15度まで）は 0 で、体は変わらない。
 * 姿勢ごとのお手本（tools/avatar/weights.py の snug）にいちばん近くなる強さを求めて、式に当てはめた。127度で 1
 */
const folded = (angle: number): number => Math.min(1.1, 0.3 + (0.7 * Math.max(0, angle) * 180) / (127 * Math.PI)) * ease((angle * 180) / (45 * Math.PI) - 1 / 3);

/** 関節ごとに、回転（x,y,z,w）と移動（x,y,z,補正の形の効き具合）の8つずつ。体のデータの点 v は、回転(v)＋移動 に動く（結果は W）。幅が 関節の数 × 2 の、浮動小数点のテクスチャとして渡す */
export const boneTable = (): Float32Array => new Float32Array(BONES.length * 8);

const plain = [...CENTER_JOINTS, ...(['R', 'L'] as const).flatMap(s => (['clav', 'arm', 'fore', 'hand', 'thigh', 'shin', 'foot', 'toes'] as const).map(n => `${n}${s}` as const))].map(n => ({ from: J.get(n)!, to: B.get(n)! }));
const sides = (['R', 'L'] as const).map(s => {
  const j = (n: string) => J.get(`${n}${s}` as JointName)!, b = (n: Side) => B.get(n + s)!;
  // 腕の向きは、休めの向き（bone）から、斜め前の水平（out）を通って測る。まっすぐ測ると、腕が真上のとき、ひねりが決まらずに飛ぶ。
  // こうすると、決まらないのは out のちょうど反対（体の後ろの内側）だけで、腕はそこへ行かない
  const bone = unit(sub(restOf(`fore${s}`), restOf(`arm${s}`))), out = unit([s === 'R' ? -1 : 1, 0, 1]);
  return {
    bone, out, raise: arc(bone, out), blade: [-0.565, 0, s === 'R' ? -0.825 : 0.825] as Vec3, // blade は、肩甲骨の平たい面に垂直（面は、真横から35度くらい前を向く）
    axis: unit(sub(restOf(`hand${s}`), restOf(`fore${s}`))),
    j: { clav: j('clav'), arm: j('arm'), fore: j('fore'), twist: j('twist'), hand: j('hand'), thigh: j('thigh'), shin: j('shin'), fingA: j('fingA'), fingB: j('fingB'), thumb: j('thumb') },
    mine: (q: Q): Q => (s === 'R' ? flip(q) : q),
    clav: b('clav'), scp: b('scp'), sh: [b('sh1'), b('sh2'), b('sh3')], at: [b('at0'), b('at1'), b('at2'), b('at3')], elb: [b('elb1'), b('elb2'), b('elb3')], tw: [b('tw1'), b('tw2'), b('tw3'), b('wr1')], wr2: b('wr2'), hip: [b('hip1'), b('hip2'), b('hip3')], anchors: [b('asis'), b('pubis'), b('isch')], kne: [b('kne1'), b('kne2'), b('kne3')],
    fingers: FINGERS.map(f => ({ ...f, bones: [b(`${f.name}A`), b(`${f.name}B`), b(`${f.name}C`)] })), wrist: b('hand'), thumb: b('thuA'), elbow: b('fore'), hipBone: b('thigh'), kneeBone: b('shin'),
  };
});
const PELVIS = J.get('pelvis')!, CHEST = J.get('chest')!;
/** 深く曲げたとき、ANCHOR の3か所を、太ももの前（＋）か後ろ（−）へ逃がす量（m） */
const BULGE = [0.04, 0, -0.035] as const;
/** 体のデータの座標での、関節の位置 */
const AT = BONE_REST.map(v => sub(v, MODEL_OFFSET));

/** RigFrame から、シェーダーに渡す表を作る */
export function fillBones({ p, q }: RigFrame, out: Float32Array): void {
  const turn = (i: number): Q => [q[i * 4]!, q[i * 4 + 1]!, q[i * 4 + 2]!, q[i * 4 + 3]!];
  const place = (i: number): Vec3 => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
  /** 関節 bone を、回転 r・位置 at（そこを中心に回る）で */
  const put = (bone: number, r: Q, at: Vec3): void => {
    const move = sub(at, rot(r, AT[bone]!)), o = bone * 8; // 移動 = 位置 − 回転（休めの位置）
    out.set(r, o); out.set(move, o + 4); out[o + 7] = 0;
  };
  for (const { from, to } of plain) put(to, turn(from), place(from));
  const chest = turn(CHEST);
  for (const { j, bone, out: ahead, raise, blade, axis, clav: root, scp, sh, at, elb, tw, wr2, hip, anchors, kne, fingers, wrist, thumb, elbow, hipBone, kneeBone, mine } of sides) {
    const clav = turn(j.clav), arm = turn(j.arm), fore = turn(j.fore), hand = turn(j.hand), pelvis = turn(PELVIS), thigh = turn(j.thigh), shin = turn(j.shin);
    const between = (bones: readonly number[], a: Q, rel: Q, from: number): void => bones.forEach((bone, i) => put(bone, mul(a, part(rel, (i + 1) / 4)), place(from)));
    // 上腕: 鎖骨から見た回転を、骨の向きを変える分（swing）と、骨の軸まわりのひねり（roll）に分ける
    const rel = mul(inv(clav), arm), way = rot(rel, bone), swing = mul(arc(ahead, way), raise), roll = angleOf(near(mul(inv(swing), rel)), bone);
    between(sh, clav, swing, j.arm);
    at.forEach((k, i) => put(k, mul(mul(clav, swing), about(bone, (roll * i) / 4)), place(j.arm)));
    const lifted = Math.acos(Math.min(1, Math.max(-1, -rot(mul(inv(chest), arm), bone)[1]))) * 180 / Math.PI;
    put(scp, mul(clav, about(blade, bladeTurn(lifted))), place(j.arm));
    out[root * 8 + 7] = raised(way[0] * Math.sign(ahead[0]), way[1], way[2]);
    const bent = near(mul(inv(arm), fore));
    between(elb, arm, bent, j.fore);
    out[elbow * 8 + 7] = Math.min(1.1, 2 * Math.acos(Math.min(1, bent[3])) / FOLD);
    between(hip, pelvis, near(mul(inv(pelvis), thigh)), j.thigh);
    // 深く曲げると、骨盤の3か所は太ももの骨のすぐそばまで来る。そのまま留めると付け根がくびれるので、前の角は前へ、座骨は後ろへ逃がす（押された肉がふくらむ分）
    const down = rot(mul(inv(pelvis), thigh), [0, -1, 0]), deep = Math.min(1, Math.max(0, (down[1] - 0.1) / 0.55)), bulge = deep * deep * (3 - 2 * deep);
    anchors.forEach((bone, i) => put(bone, thigh, add(add(place(PELVIS), rot(pelvis, sub(BONE_REST[bone]!, BONE_REST[0]!))), rot(thigh, [0, 0, bulge * BULGE[i]!]))));
    out[hipBone * 8 + 7] = folded(Math.atan2(down[2], -down[1]));
    const kneeling = near(mul(inv(thigh), shin));
    between(kne, thigh, kneeling, j.shin);
    out[kneeBone * 8 + 7] = folded(2 * Math.acos(Math.min(1, kneeling[3])));
    // 前腕のひねり。手までの分は180度をこえることがあるので、半分だけひねった twist から数える
    const half = angleOf(near(mul(inv(fore), turn(j.twist))), axis);
    tw.forEach((bone, i) => put(bone, mul(fore, about(axis, (half * (i + 1)) / 2)), place(i < 3 ? j.fore : j.hand)));
    const full = mul(fore, about(axis, half * 2));
    put(wr2, mul(full, part(near(mul(inv(full), hand)), 0.5)), place(j.hand));

    // 指: 付け根から先へ、1つずつつなぐ。計算は左手で書き、右手は mine で入れかえる
    const bendA = -angleOf(near(mine(mul(inv(hand), turn(j.fingA)))), ACROSS), bendB = -angleOf(near(mine(mul(inv(turn(j.fingA)), turn(j.fingB)))), ACROSS);
    const chain = (first: number, q0: Q, at0: Vec3, rest: readonly { bone: number; q: Q }[]): void => {
      let from = first, r = q0, at = at0;
      for (const { bone, q: next } of rest) { at = add(at, rot(r, sub(BONE_REST[bone]!, BONE_REST[from]!))); r = next; from = bone; put(bone, r, at); }
    };
    for (const { bones, bend: [a, b, c], shut } of fingers) {
      const side = about(PALM, shut * Math.max(bendB, GATHER * FIST)), sums = [a * bendA, a * bendA + b * bendB, a * bendA + (b + c) * bendB];
      chain(wrist, hand, place(j.hand), bones.map((bone, i) => ({ bone, q: mul(hand, mine(mul(about(ACROSS, -sums[i]!), side))) })));
    }
    const close = bendB / FIST, grip = ease((close - LOOSE) / (1 - LOOSE)), press = ease(close / FLAT);
    let r = hand;
    const [root0, ...rest] = THUMB.map(({ loose, fist, flat }, i) => ({ bone: thumb + i, q: (r = mul(r, mine(turnBy(mix(mix(loose, fist, grip), flat, press))))) }));
    put(thumb, root0!.q, place(j.thumb));
    chain(thumb, root0!.q, place(j.thumb), rest);
  }
}

/** _GRT・_GRB が 1 のときの、重みの変わり方（1m あたり。値は平方根で入っている）。tools/avatar/weights.py の GRAD と同じ */
export const GRAD = 160;
/** _FIX が 1 のときの、補正の形のずれ（m）。tools/avatar/weights.py の FIX と同じ */
export const FIX = 0.254;

/**
 * 頂点シェーダーの、曲げる部分。bend(点, 法線) を呼ぶと、休めの姿勢の点が、いまの形の W の点になる。
 * わきや股のように大きく伸びる所では、法線を骨と一緒に回すだけだと、面の向きとずれて不自然に光る。
 * そこで、面に沿った2つの向き（接線）が、重みの変わり方（_grt・_grb）も入れてどう動くかを計算し、その2つから法線を作る。
 * 深いしわの奥は、面がつぶれたり裏返ったりして向きが乱れるので、骨と一緒に回した法線を少し混ぜる。
 * open は、面のつぶれぐあい。休めの姿勢のままなら 1、しわの奥や、片方へだけ強く引き伸ばされた所ほど 0 に近い。
 *
 * 骨4つの重みだけでは、腕を大きく上げた肩や、深く曲げた肘の形は作れない（ひだ・ちぎれた縁・皮ふのふくらみが残る）。そこで、お手本とのずれ（_fix）と、
 * お手本の法線（_fxn）とを持っておき、関節の動きに応じて（表の移動の w が 0〜1）足す。どちらも、骨の回転を重みで混ぜた向きから見たもの
 */
export const SKIN_GLSL = /* glsl */`
uniform highp sampler2D uBone;   // 関節の表。uniform の配列にすると、頂点シェーダーに渡せる数（少ない端末で vec4 256個）を超える
attribute vec4 _jnt;
attribute vec4 _bon;
attribute vec4 _grt;
attribute vec4 _grb;
attribute vec4 _fix;   // w は、効き具合を持つ関節の番号（0 は、補正なし）
attribute vec4 _fxn;   // 休めの法線からの差（÷4）。w は、どこまでお手本に寄せるか（0〜7）× 4 ＋ お手本での open（0〜3）
float open = 1.0;
vec3 axis = vec3(0.0, 1.0, 0.0);   // 休めの姿勢で上を向いていた向き（手足や胴の、長い方）の、いまの向き
vec4 boneAt(int i) { return texelFetch(uBone, ivec2(i, 0), 0); }
vec3 spin(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void bend(inout vec3 p, inout vec3 n) {
  float s = n.z >= 0.0 ? 1.0 : -1.0, k = -1.0 / (s + n.z), m = n.x * n.y * k;
  vec3 t = vec3(1.0 + s * n.x * n.x * k, s * m, -s * n.x), b = vec3(m, s + n.y * n.y * k, -n.y);
  vec3 x[4], at = vec3(0.0), tt = vec3(0.0), bb = vec3(0.0), nn = vec3(0.0), up = vec3(0.0);
  vec3 own = n;
  vec4 first = boneAt(int(_jnt.x + 0.5) * 2), turn = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    int j = int(_jnt[i] + 0.5) * 2;
    vec4 q = boneAt(j);
    float w = _bon[i];
    x[i] = spin(q, p) + boneAt(j + 1).xyz;
    at += w * x[i]; tt += w * spin(q, t); bb += w * spin(q, b); nn += w * spin(q, n); turn += (dot(q, first) < 0.0 ? -w : w) * q;
    up += w * spin(q, vec3(0.0, 1.0, 0.0));
  }
  vec4 gt = _grt * abs(_grt) * ${GRAD.toFixed(1)}, gb = _grb * abs(_grb) * ${GRAD.toFixed(1)};
  for (int i = 0; i < 4; i++) { vec3 d = x[i] - at; tt += gt[i] * d; bb += gb[i] * d; }
  vec3 c = cross(tt, bb);
  open = length(c) / max(1.0, max(dot(tt, tt), dot(bb, bb)));
  p = at; n = normalize(c + 0.35 * nn); axis = up;
  float on = boneAt(int(_fix.w * 127.0 + 0.5) * 2 + 1).w;
  if (on > 0.0) {
    turn = normalize(turn); p += spin(turn, _fix.xyz) * ${FIX.toFixed(3)} * on;
    // 法線のほうは、効き具合の2乗で寄せる。腕を半分だけ上げたときに、いっぱいに上げたときのしわの向きが、線になって見えないように
    int kept = int(_fxn.w * 127.0 + 0.5); on = min(on * on, 1.0) * float(kept / 4) / 7.0;
    n = normalize(mix(n, spin(turn, normalize(own + 4.0 * _fxn.xyz)), on)); open = mix(open, float(kept % 4) / 3.0, on);
  }
}
`;
