// カメラの置き場所（three を読まない）。種目の動きの全体が、画面に入るように決める
import type { Vec3 } from './skeleton.ts';
import type { FormView } from './types.ts';
import type { Motion } from './motion.ts';
import { poseAt } from './motion.ts';
import { BALLS, skinPoint } from './shape.ts';
import { placed } from './gear.ts';
import { add, dot, norm, scale, smooth, sub, DEG } from './math.ts';

export interface CameraSpot { yaw: number; pitch: number; target: Vec3; distance: number; /** 横に回したときに、高くする分 */ lift?: Lift }
/** 横の向き（度）→ 見下ろす角度に足す分（度）と、離れる倍率 */
export type Lift = (yaw: number) => { up: number; back: number };

/** 向き（yaw 0 = 体の正面、＋で本人の左側へ。pitch = 見下ろす角度）→ 狙いから見たカメラの方・画面の右・画面の上 */
export function viewAxes(yaw: number, pitch: number): { toCamera: Vec3; right: Vec3; up: Vec3 } {
  const y = yaw * DEG, p = pitch * DEG;
  return {
    toCamera: [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)],
    right: [Math.cos(y), 0, -Math.sin(y)],
    up: [-Math.sin(y) * Math.sin(p), Math.cos(p), -Math.cos(y) * Math.sin(p)],
  };
}

const LYING = 50, CLEAR = 40, MOST = 25, BACK = 0.01;
/**
 * 寝る種目・水平近くまで倒れたままの種目を、足（お尻）の側へ回すほど、カメラを高くする分。低いままだと、頭が胴のかげに隠れて、首のない体に見える。
 * 相手は、骨盤から頭への向き（trunk。動きの間のもの）が、ずっと LYING 度より低い種目。胴を CLEAR 度から見下ろす所まで上げる（多くて MOST 度）。見本の向き view と、それより頭の側では 0。
 * 高くすると、上げた重りと足が、画面の上下へ広がる。題と操作の列にかからないように、高くした1度ごとに BACK だけ離れる
 */
export function liftFor(trunk: readonly Vec3[], view: { yaw: number; pitch: number }): Lift | undefined {
  const rise = trunk.map(t => Math.asin(norm(t)[1]) / DEG), most = Math.min(MOST, CLEAR - Math.min(...rise) - view.pitch);
  if (Math.max(...rise) > LYING || most <= 0) return undefined;
  const way = trunk.reduce(add), head = Math.atan2(way[0], way[2]), far = (yaw: number) => (1 - Math.cos(yaw * DEG - head)) / 2, from = far(view.yaw); // 0 = 頭の側、1 = 足の側
  return yaw => { const x = far(yaw), up = x > from ? most * smooth(x, from, 1) : 0; return { up, back: 1 + up * BACK }; };
}

/** 動きの始めから終わりまで、体と、体の近くの器具が入る場所。aspect = 画面の横 ÷ 縦、fov = 縦の画角（度） */
export function frameMove(at: Motion, view: FormView, aspect: number, fov = 20): CameraSpot {
  const points: { p: Vec3; r: number }[] = [], trunk: Vec3[] = [];
  for (const u of [0, 0.25, 0.5, 0.75, 1]) {
    const { rig, gear } = poseAt(at, u);
    const body = BALLS.map(b => ({ p: skinPoint(rig, b.rest, b.weights), r: b.r }));
    points.push(...body); trunk.push(sub(rig.pos('head'), rig.pos('pelvis')));
    // 長いバーの端や、奥の柱は、切れてもよい。体の外 25cm までの分だけ入れる
    const lo = [0, 1, 2].map(k => Math.min(...body.map(b => b.p[k]!)) - 0.25), hi = [0, 1, 2].map(k => Math.max(...body.map(b => b.p[k]!)) + 0.25);
    const clip = (v: Vec3): Vec3 => v.map((x, k) => Math.min(hi[k]!, Math.max(lo[k]!, x))) as unknown as Vec3;
    for (const g of gear) for (const part of placed(g)) if (!part.ghost) points.push(...(part.shape === 'rod' ? [part.from, part.to] : [part.at]).map(p => ({ p: clip(p), r: 0.02 })));
  }
  const { toCamera, right, up } = viewAxes(view.yaw, view.pitch);
  const range = (axis: Vec3): [number, number] => {
    let a = Infinity, b = -Infinity;
    for (const { p, r } of points) { const d = dot(p, axis); a = Math.min(a, d - r); b = Math.max(b, d + r); }
    return [a, b];
  };
  const x = range(right), y = range(up), z = range(toCamera), t = Math.tan((fov * DEG) / 2);
  const target = add(add(scale(right, (x[0] + x[1]) / 2), scale(up, (y[0] + y[1]) / 2)), scale(toCamera, (z[0] + z[1]) / 2));
  const half = Math.max((y[1] - y[0]) / 2 / t, (x[1] - x[0]) / 2 / (t * aspect));
  return { yaw: view.yaw, pitch: view.pitch, lift: liftFor(trunk, view), target, distance: (half * 1.06 + (z[1] - z[0]) * 0.35) / (view.zoom || 1) };
}
