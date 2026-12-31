// シーテッドロウ: 胴を立てたまま、先に肩甲骨を寄せ、肘を脇腹に沿って後ろへ引いて、取っ手をへその少し上へ
import { closeGrip } from '../gear.ts';
import { cableStation, rowSeat } from '../machines.ts';
import { addScaled } from '../math.ts';
import { aim, hold, keys, mix, reachTo, sitAt, torso } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const S = rowSeat({ knee: 25 }), sit = (u: number) => sitAt(S.seat, { lean: mix(6, 1, u), spine: mix(0, -7, u), neck: mix(-6, 0, u) });
const blades = (u: number) => ({ back: keys(u, [[0, -13], [0.3, 3], [0.65, 14], [1, 18]]), up: mix(2, -6, u) });
/** 取っ手の傾き。金具で首を振るので、ケーブルの線と前腕の間を向く（手首が折れない） */
const tilt = (u: number) => mix(-12, 5, u);
const grips = (at: Vec3, u: number) => hold(at, { width: 0.13, style: 'neutral', thumb: aim(180 + tilt(u)), elbow: [0.5, -0.6, -1] });
const far = reachTo(sit(0), torso(sit(0)).at([0, 1.2, 0.2]), [0, 0, 1], at => grips(at, 0), 8, blades(0)), near = torso(sit(1)).at([0, 1.15, 0.185], 'spine2');
const pull = (u: number) => aim(90 + tilt(u)), tie = (at: Vec3, u: number) => addScaled(at, pull(u), 0.165), station = cableStation(S.pulley, tie(far, 0));

export const at: Motion = u => {
  const grip = mix(far, near, u);
  return {
    ...sit(u), blades: blades(u), legs: S.legs, arms: grips(grip, u), gear: [...S.gear, closeGrip(grip, pull(u)), ...station(tie(grip, u))],
    touch: [{ part: 'hips', gear: 'シート' }, { part: 'foot', gear: '足の板' }],
  };
};
