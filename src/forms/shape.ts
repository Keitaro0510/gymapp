// 体の太さ（three を読まない）。体を球の集まりで表して、当たりの確かめ（check.ts）と、カメラの範囲（camera.ts）に使う
import { BALL_ROWS } from './balls.ts';
import { CENTER_JOINTS, REST_AXES, REST_LEFT } from './skeleton.ts';
import type { CenterJoint, JointName, Vec3 } from './skeleton.ts';
import { add, flip, norm, scale } from './math.ts';
import type { Rig } from './rig.ts';

/** 皮ふの1点が、どの関節にどれだけ付いて動くか（合計 1） */
export type Weights = readonly (readonly [JointName, number])[];

/** 手の座標（手首から、指の方 a・親指の側 c・手のひらの面の方 p）の点の、休めの姿勢での位置（左） */
export const handPoint = (a: number, c: number, p: number): Vec3 =>
  add(REST_LEFT.hand, add(add(scale(norm(REST_AXES.handAlong), a), scale(norm(REST_AXES.handAcross), c)), scale(norm(REST_AXES.handPalm), p)));

export type BodyPart = 'head' | 'neck' | 'back' | 'waist' | 'hips' | 'upperArm' | 'foreArm' | 'hand' | 'thigh' | 'knee' | 'shin' | 'foot';
export const PART_LABEL: Readonly<Record<BodyPart, string>> = {
  head: '頭', neck: '首', back: '胸・背中', waist: '腹・腰', hips: 'お尻', upperArm: '上腕', foreArm: '前腕', hand: '手', thigh: '太もも', knee: '膝', shin: 'すね', foot: '足',
};
export interface Ball { part: BodyPart; side: 'L' | 'R' | 'C'; rest: Vec3; r: number; weights: Weights }

/** 体を、球の集まりで表したもの。皮ふとのずれは、休めの姿勢で 1cm くらいまで。指は入れない */
export const BALLS: readonly Ball[] = BALL_ROWS.flatMap(([part, x, y, z, r, ...w]) => {
  const on = (side: 'L' | 'R'): Weights => w.flatMap((j, i) => (typeof j === 'string' ? [[(CENTER_JOINTS as readonly string[]).includes(j) ? j as CenterJoint : `${j}${side}` as JointName, w[i + 1] as number] as const] : []));
  const left: Ball = { part, side: x ? 'L' : 'C', rest: [x, y, z], r, weights: on('L') };
  return x ? [left, { ...left, side: 'R', rest: flip(left.rest), weights: on('R') }] : [left];
});

/** 休めの姿勢での点を、付いている関節で動かす */
export function skinPoint(rig: Rig, rest: Vec3, weights: Weights): Vec3 {
  let x = 0, y = 0, z = 0;
  for (const [j, w] of weights) { const p = rig.at(j, rest); x += p[0] * w; y += p[1] * w; z += p[2] * w; }
  return [x, y, z];
}
