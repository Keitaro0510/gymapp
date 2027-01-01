// ベクトルと回転の、小さな道具（three を読まない。Node のテストからもそのまま使う）。
// 角度は、すべて度。回転（クォータニオン）は x, y, z, w の順
import type { Quat, Vec3 } from './skeleton.ts';

export const DEG = Math.PI / 180;

export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
/** a から b までを、なめらかに 0〜1 で返す（両端で傾き 0） */
export function smooth(x: number, a = 0, b = 1): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// ---- ベクトル ----
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
/** a + b × s */
export const addScaled = (a: Vec3, b: Vec3, s: number): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// Math.hypot は何倍も遅いので、使わない（1周の確かめで、100万回ほど呼ぶ）
export const len = (a: Vec3): number => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const dist = (a: Vec3, b: Vec3): number => len(sub(a, b));
export function norm(a: Vec3): Vec3 {
  const l = len(a);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
}
export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** v から、軸 n（長さ1）に沿った分を取りのぞいて、長さ1にする。ほとんど残らないときは null */
export function across(v: Vec3, n: Vec3): Vec3 | null {
  const p = addScaled(v, n, -dot(v, n));
  const l = len(p);
  return l > 1e-6 ? scale(p, 1 / l) : null;
}
/** n に垂直な、どれか1つの向き */
export function anyAcross(n: Vec3): Vec3 {
  return across([0, 1, 0], n) ?? across([0, 0, 1], n) ?? [1, 0, 0];
}
/** 2つの向きの間の角度（度。0〜180） */
export const angleBetween = (a: Vec3, b: Vec3): number => Math.atan2(len(cross(a, b)), dot(a, b)) / DEG;
/** 左右を入れかえる */
export const flip = (a: Vec3): Vec3 => [-a[0], a[1], a[2]];

// ---- 回転 ----
export const IDENTITY: Quat = [0, 0, 0, 1];
/** a のあとの回転… ではなく「b を先に回してから a を回す」 */
export const qMul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qInv = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
export function qNorm(q: Quat): Quat {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
/** v を q で回す */
export function qRot(q: Quat, v: Vec3): Vec3 {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
/** 軸（長さ1でなくてよい）のまわりに deg 度（右ねじの向きが＋） */
export function qAxis(axis: Vec3, deg: number): Quat {
  const n = norm(axis), h = (deg * DEG) / 2, s = Math.sin(h);
  return [n[0] * s, n[1] * s, n[2] * s, Math.cos(h)];
}
/** 直交する3つの向き（長さ1）を並べた行列を、回転にする */
function qBasis(x: Vec3, y: Vec3, z: Vec3): Quat {
  const t = x[0] + y[1] + z[2];
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2;
    return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  }
  if (y[1] > z[2]) {
    const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2;
    return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}
/** 向き a を to へ、そのまわりの向きを、b が toB の側に来るように決める回転（a → to はぴったり、b → toB はできるだけ） */
export function qFrame(a: Vec3, b: Vec3, to: Vec3, toB: Vec3): Quat {
  const x0 = norm(a), y0 = across(b, x0) ?? anyAcross(x0), z0 = cross(x0, y0);
  const x1 = norm(to), y1 = across(toB, x1) ?? anyAcross(x1), z1 = cross(x1, y1);
  return qNorm(qMul(qBasis(x1, y1, z1), qInv(qBasis(x0, y0, z0))));
}
/** a を b に向ける、いちばん小さい回転 */
export function qBetween(a: Vec3, b: Vec3): Quat {
  const x = norm(a), y = norm(b), d = dot(x, y);
  if (d < -0.999999) return qAxis(anyAcross(x), 180);
  const c = cross(x, y);
  return qNorm([c[0], c[1], c[2], 1 + d]);
}
/** 近い方を通って、a から b へ t（0〜1）だけ進む */
export function qSlerp(a: Quat, b: Quat, t: number): Quat {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d = Math.abs(d);
  if (d > 0.9995) return qNorm([a[0] + (b[0] * s - a[0]) * t, a[1] + (b[1] * s - a[1]) * t, a[2] + (b[2] * s - a[2]) * t, a[3] + (b[3] * s - a[3]) * t]);
  const h = Math.acos(d), k = Math.sin(h), p = Math.sin((1 - t) * h) / k, r = (Math.sin(t * h) / k) * s;
  return [a[0] * p + b[0] * r, a[1] * p + b[1] * r, a[2] * p + b[2] * r, a[3] * p + b[3] * r];
}
/** 軸のまわりのひねりの角度（度。−180〜180）。q を「軸まわりのひねり」と「残りの振れ」に分けたときの、ひねり */
export function qTwist(q: Quat, axis: Vec3): number {
  const n = norm(axis);
  let a = 2 * Math.atan2(q[0] * n[0] + q[1] * n[1] + q[2] * n[2], q[3]) / DEG;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return a;
}
/** 2つの回転の間の角度（度） */
export function qAngle(a: Quat, b: Quat): number {
  const r = qMul(qInv(a), b);
  return 2 * Math.atan2(Math.hypot(r[0], r[1], r[2]), Math.abs(r[3])) / DEG;
}
/** 左右を入れかえる（x=0 の面での鏡） */
export const qFlip = (q: Quat): Quat => [q[0], -q[1], -q[2], q[3]];
