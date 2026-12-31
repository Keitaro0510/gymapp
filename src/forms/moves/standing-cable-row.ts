// スタンディングケーブルロウ: 膝をゆるめて立ち、腰から下も胴も動かさず、肘を脇腹に沿って後ろへ引いて、取っ手をへその上へ
import { closeGrip } from '../gear.ts';
import { cableStation } from '../machines.ts';
import { addScaled } from '../math.ts';
import { aim, hold, keys, mix, reachTo, stand, torso } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const PULLEY: Vec3 = [0, 1.15, 1.2], base = stand({ width: 0.3, out: 10, bend: 22, lean: 3, spine: -3 });
const pose = (u: number) => ({ ...base, lean: mix(4, 1, u), spine: mix(-1, -6, u), neck: mix(-3, 0, u) });
const blades = (u: number) => ({ back: keys(u, [[0, -11], [0.3, 4], [0.65, 14], [1, 18]]), up: mix(1, -6, u) });
/** 取っ手の傾き。金具で首を振るので、ケーブルの線と前腕の間を向く（手首が折れない） */
const tilt = (u: number) => mix(-12, 3, u);
const grips = (at: Vec3, u: number) => hold(at, { width: 0.13, style: 'neutral', thumb: aim(180 + tilt(u)), elbow: [0.5, -0.6, -1] });
const far = reachTo(pose(0), torso(pose(0)).at([0, 1.2, 0.2]), [0, 0, 1], at => grips(at, 0), 8, blades(0)), near = torso(pose(1)).at([0, 1.11, 0.185], 'spine2');
const pull = (u: number) => aim(90 + tilt(u)), tie = (at: Vec3, u: number) => addScaled(at, pull(u), 0.165), station = cableStation(PULLEY, tie(far, 0));

export const at: Motion = u => {
  const grip = mix(far, near, u);
  return { ...pose(u), blades: blades(u), arms: grips(grip, u), gear: [closeGrip(grip, pull(u)), ...station(tie(grip, u))] };
};
