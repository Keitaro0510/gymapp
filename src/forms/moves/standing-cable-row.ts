// スタンディングケーブルロウ: 胴を立てたまま、膝を軽く曲げ、お尻を少し引いて立つ（10kg に前から引かれても、足の裏の真ん中〜前寄りで踏んばれる）。
// 腰から下も胴も止めたまま、肘を脇腹に沿って後ろへ引いて、取っ手をおへその少し上へ
import { closeGrip } from '../gear.ts';
import { cableStation } from '../machines.ts';
import { addScaled } from '../math.ts';
import { aim, hold, keys, mix, reachTo, stand, torso } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const PULLEY: Vec3 = [0, 0.96, 1.15], base = stand({ width: 0.3, out: 10, bend: 26, lean: 4, hips: -0.175 });
const pose = (u: number) => ({ ...base, spine: mix(0, -2, u), neck: mix(-4, -3, u) });
const blades = (u: number) => ({ back: keys(u, [[0, -11], [0.3, 4], [0.65, 14], [1, 18]]), up: mix(1, -6, u) });
/** 取っ手の傾き。金具で首を振るので、ケーブルの線と前腕の間を向く（手首が折れない） */
const tilt = (u: number) => keys(u, [[0, -14], [0.35, -3], [0.7, -1], [1, -5]]);
const grips = (at: Vec3, u: number) => hold(at, { width: 0.13, style: 'neutral', thumb: aim(180 + tilt(u)), elbow: [0.5, -0.6, -1] });
const far = reachTo(pose(0), [0, 1.16, 0.2], [0, 0, 1], at => grips(at, 0), 8, blades(0)), near = torso(pose(1)).at([0, 1.1, 0.19], 'spine2');
const pull = (u: number) => aim(90 + tilt(u)), tie = (at: Vec3, u: number) => addScaled(at, pull(u), 0.165), station = cableStation(PULLEY, tie(far, 0));

export const at: Motion = u => {
  // ゆっくり引き始める（肩甲骨が先に寄り、肘はそのあとを追う）
  const grip = mix(far, near, (u * (1.6 + u)) / 2.6);
  return { ...pose(u), blades: blades(u), arms: grips(grip, u), gear: [closeGrip(grip, pull(u)), ...station(tie(grip, u))] };
};
