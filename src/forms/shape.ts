// 体の太さ（three を読まない）。当たりの確かめ（check.ts）と、仮の人型（tools/forms/mannequin.ts）が使う。
// 休めの姿勢の体のデータを輪切りにして測った値。前後は skeleton.ts の SURFACE と同じ
import { REST_AXES, REST_LEFT, SURFACE } from './skeleton.ts';
import type { JointName, Vec3 } from './skeleton.ts';
import { across, add, addScaled, cross, lerp, norm, smooth, sub } from './math.ts';
import { GRIP_ALONG, PALM_SKIN } from './rig.ts';
import type { Rig } from './rig.ts';

/** 皮ふの1点が、どの関節にどれだけ付いて動くか（合計 1） */
export type Weights = readonly (readonly [JointName, number])[];

/** 表 [y, 値] を、直線でつないで読む（y の並びは、上から下でも下から上でもよい） */
function table(rows: readonly (readonly [number, number])[], y: number): number {
  const t = [...rows].sort((a, b) => a[0] - b[0]);
  const first = t[0]!, last = t[t.length - 1]!;
  if (y <= first[0]) return first[1];
  if (y >= last[0]) return last[1];
  const i = t.findIndex(r => r[0] >= y), a = t[i - 1]!, b = t[i]!;
  return a[1] + ((b[1] - a[1]) * (y - a[0])) / (b[0] - a[0]);
}

/** 胴と頭の幅（体の真ん中から外まで。腕は入れない） */
const WIDTH: readonly (readonly [number, number])[] = [
  [1.715, 0.02], [1.7, 0.052], [1.66, 0.077], [1.62, 0.078], [1.58, 0.07], [1.54, 0.063], [1.5, 0.058], [1.47, 0.066], [1.44, 0.11], [1.42, 0.145],
  [1.38, 0.172], [1.34, 0.174], [1.3, 0.168], [1.26, 0.163], [1.22, 0.158], [1.18, 0.155], [1.14, 0.15], [1.1, 0.143], [1.06, 0.141], [1.02, 0.148],
  [0.98, 0.155], [0.94, 0.162], [0.9, 0.165], [0.86, 0.167], [0.82, 0.165],
];
/** 首の前（あごより下）は、SURFACE の表が粗いので足す */
const FRONT: readonly (readonly [number, number])[] = [...SURFACE.front, [1.485, 0.056], [1.47, 0.05], [1.7, 0.07], [1.715, 0.03]];
const BACK: readonly (readonly [number, number])[] = [...SURFACE.back, [1.54, -0.065], [1.58, -0.087], [1.66, -0.097], [1.7, -0.069], [1.715, -0.03], [1.46, -0.08], [1.42, -0.105]];
export const trunkWidth = (y: number): number => table(WIDTH, y);
export const trunkFront = (y: number): number => table(FRONT, y);
export const trunkBack = (y: number): number => table(BACK, y);

/** 胴の高さ y（休めの姿勢）の点が、背骨のどの関節に付いて動くか */
export function trunkWeights(y: number): Weights {
  const c = [smooth(y, 0.97, 1.08), smooth(y, 1.09, 1.19), smooth(y, 1.25, 1.35), smooth(y, 1.43, 1.49), smooth(y, 1.51, 1.57)];
  const names = ['pelvis', 'spine1', 'spine2', 'chest', 'neck', 'head'] as const;
  const out: [JointName, number][] = [];
  names.forEach((n, i) => { const w = (i ? c[i - 1]! : 1) - (i < 5 ? c[i]! : 0); if (w > 0.001) out.push([n, w]); });
  return out;
}

/** 手足の輪切り: 骨に沿った位置 t（0 = 根もと、1 = 先）・中心のずれ（外・前）・半径（横・前後） */
export interface Slice { t: number; out: number; front: number; w: number; d: number }
const S = (t: number, out: number, front: number, w: number, d: number): Slice => ({ t, out, front, w, d });
export const LIMBS = {
  upperArm: [S(-0.12, 0.004, 0, 0.034, 0.036), S(0, 0.006, 0.002, 0.056, 0.058), S(0.12, 0.004, 0.002, 0.064, 0.066), S(0.25, 0.002, 0.002, 0.062, 0.068), S(0.5, 0.003, -0.004, 0.056, 0.062), S(0.75, 0.006, -0.009, 0.048, 0.053), S(0.88, 0.009, -0.008, 0.046, 0.048), S(1, 0.011, -0.005, 0.046, 0.044)],
  foreArm: [S(0, 0.011, -0.005, 0.046, 0.045), S(0.15, 0.008, -0.008, 0.049, 0.045), S(0.35, 0.005, -0.007, 0.047, 0.041), S(0.5, 0.002, -0.006, 0.042, 0.038), S(0.65, 0, -0.006, 0.036, 0.033), S(0.8, -0.002, -0.004, 0.031, 0.028), S(1, -0.005, 0, 0.031, 0.024)],
  thigh: [S(0.02, 0, 0.004, 0.084, 0.098), S(0.15, 0, 0, 0.0845, 0.0925), S(0.35, 0.005, 0.012, 0.081, 0.088), S(0.5, 0.005, 0.014, 0.077, 0.085), S(0.65, 0.008, 0.0145, 0.069, 0.077), S(0.8, 0.005, 0.014, 0.061, 0.069), S(0.92, 0.002, 0.013, 0.057, 0.066), S(1, 0.004, 0.008, 0.056, 0.065)],
  shin: [S(0, 0.004, 0.008, 0.056, 0.066), S(0.08, 0.008, -0.004, 0.054, 0.065), S(0.25, 0.009, -0.0195, 0.0585, 0.0665), S(0.35, 0.009, -0.0225, 0.057, 0.0645), S(0.5, 0.009, -0.023, 0.049, 0.054), S(0.65, 0.006, -0.0205, 0.04, 0.0435), S(0.8, 0.003, -0.021, 0.034, 0.04), S(0.93, 0, -0.018, 0.034, 0.045), S(1, 0.001, -0.012, 0.036, 0.052)],
} as const satisfies Record<string, readonly Slice[]>;
export type LimbName = keyof typeof LIMBS;

interface LimbFrame { root: Vec3; end: Vec3; out: Vec3; front: Vec3; main: 'arm' | 'fore' | 'thigh' | 'shin'; }
const limbFrame = (root: Vec3, end: Vec3, side: Vec3, main: LimbFrame['main']): LimbFrame => {
  const d = norm(sub(end, root)), out = across(side, d)!;
  return { root, end, out, front: cross(d, out), main }; // 下向きの骨 × 外 = 前
};
export const LIMB_FRAME: Record<LimbName, LimbFrame> = {
  upperArm: limbFrame(REST_LEFT.arm, REST_LEFT.fore, REST_AXES.elbow, 'arm'),
  foreArm: limbFrame(REST_LEFT.fore, REST_LEFT.hand, REST_AXES.elbow, 'fore'),
  thigh: limbFrame(REST_LEFT.thigh, REST_LEFT.shin, [1, 0, 0], 'thigh'),
  shin: limbFrame(REST_LEFT.shin, REST_LEFT.foot, [1, 0, 0], 'shin'),
};
// 「骨の向き × 外」が前（z が＋）になるようにそろえる
for (const k of Object.keys(LIMB_FRAME) as LimbName[]) { const f = LIMB_FRAME[k]; if (f.front[2] < 0) LIMB_FRAME[k] = { ...f, front: [-f.front[0], -f.front[1], -f.front[2]] }; }
/** 輪切りの中心の、休めの姿勢での位置（左） */
export function sliceCenter(name: LimbName, s: Slice): Vec3 {
  const f = LIMB_FRAME[name];
  return addScaled(addScaled(lerp(f.root, f.end, s.t), f.out, s.out), f.front, s.front);
}

/** 手の座標（手首から、指の方 a・親指の側 c・手のひらの面の方 p）の点の、休めの姿勢での位置（左） */
export function handPoint(a: number, c: number, p: number): Vec3 {
  return add(REST_LEFT.hand, add(add(mul(REST_AXES.handAlong, a), mul(REST_AXES.handAcross, c)), mul(REST_AXES.handPalm, p)));
}
const mul = (v: Vec3, s: number): Vec3 => { const n = norm(v); return [n[0] * s, n[1] * s, n[2] * s]; };
/** 手のひらの真ん中の、皮ふの上の点（手をつく・体にそえるときの目安） */
export const PALM_POINT: Vec3 = handPoint(GRIP_ALONG, 0, PALM_SKIN);

// ---------- 当たりを確かめる球 ----------

export type BodyPart = 'head' | 'neck' | 'back' | 'waist' | 'hips' | 'upperArm' | 'foreArm' | 'hand' | 'thigh' | 'knee' | 'shin' | 'foot';
export const PART_LABEL: Readonly<Record<BodyPart, string>> = {
  head: '頭', neck: '首', back: '胸・背中', waist: '腹・腰', hips: 'お尻', upperArm: '上腕', foreArm: '前腕', hand: '手', thigh: '太もも', knee: '膝', shin: 'すね', foot: '足',
};
export interface Ball { part: BodyPart; side: 'L' | 'R' | 'C'; rest: Vec3; r: number; weights: Weights }

const flipV = (v: Vec3): Vec3 => [-v[0], v[1], v[2]];
function buildBalls(): Ball[] {
  const out: Ball[] = [];
  // 胴と頭: 高さごとに、前後の厚さの球を、横に3つ並べる
  for (let y = 0.84; y <= 1.7; y += 0.04) {
    const b = trunkBack(y), f = trunkFront(y), w = trunkWidth(y), depth = (f - b) / 2;
    const r = Math.min(depth, w), z = (f + b) / 2, part: BodyPart = y > 1.53 ? 'head' : y > 1.45 ? 'neck' : y > 1.2 ? 'back' : y > 1 ? 'waist' : 'hips';
    const spots: [number, number][] = [];
    if (w > r + 0.01) spots.push([-(w - r), z], [0, z], [w - r, z]); // 横に広い所（胴）
    else if (depth > r + 0.01) spots.push([0, b + r], [0, f - r]);      // 前後に長い所（頭）
    else spots.push([0, z]);
    for (const [x, zz] of spots) out.push({ part, side: x > 0.02 ? 'L' : x < -0.02 ? 'R' : 'C', rest: [x, y, zz], r, weights: trunkWeights(y) });
  }
  const both = (part: BodyPart, rest: Vec3, r: number, joint: string): void => {
    out.push({ part, side: 'L', rest, r, weights: [[`${joint}L` as JointName, 1]] }, { part, side: 'R', rest: flipV(rest), r, weights: [[`${joint}R` as JointName, 1]] });
  };
  for (const name of Object.keys(LIMBS) as LimbName[]) {
    const s = LIMBS[name], n = 9;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), k = Math.max(1, s.findIndex(q => q.t >= t)), a = s[k - 1]!, b = s[k]!, m = (t - a.t) / (b.t - a.t);
      const mix = (key: keyof Slice): number => a[key] + (b[key] - a[key]) * m;
      const slice: Slice = { t, out: mix('out'), front: mix('front'), w: mix('w'), d: mix('d') };
      const part: BodyPart = (name === 'thigh' && t > 0.9) || (name === 'shin' && t < 0.1) ? 'knee' : name;
      both(part, sliceCenter(name, slice), Math.min(slice.w, slice.d) * 0.98, LIMB_FRAME[name].main);
    }
  }
  // 手のひら（握ったものには触れてよいので、check では握った器具を除く）と足
  for (const [a, c] of [[0.02, 0], [0.045, 0.012], [0.07, -0.022], [0.07, 0], [0.07, 0.022]] as const) both('hand', handPoint(a, c, 0), 0.016, 'hand');
  const heel: Vec3 = [0.068, 0, -0.045], ball: Vec3 = [0.115, 0, 0.085];
  for (const [t, y, r] of [[0, 0.035, 0.033], [0.25, 0.04, 0.036], [0.5, 0.038, 0.036], [0.75, 0.032, 0.03], [1, 0.024, 0.022]] as const) both('foot', addY(lerp(heel, ball, t), y), r, 'foot');
  for (const x of [0.095, 0.12, 0.145]) both('foot', [x, 0.016, 0.125], 0.014, 'toes');
  return out;
}
const addY = (v: Vec3, y: number): Vec3 => [v[0], v[1] + y, v[2]];
/** 体を、球の集まりで表したもの */
export const BALLS: readonly Ball[] = buildBalls();

/** 休めの姿勢での点を、付いている関節で動かす */
export function skinPoint(rig: Rig, rest: Vec3, weights: Weights): Vec3 {
  let x = 0, y = 0, z = 0;
  for (const [j, w] of weights) { const p = rig.at(j, rest); x += p[0] * w; y += p[1] * w; z += p[2] * w; }
  return [x, y, z];
}
