// ラットプルダウン: 胸を張って少し後ろに傾けた胴のまま、肘を下と後ろへ引いて、バーを鎖骨の下まで下ろす
import { cable, latBar, latMachine, weight } from '../gear.ts';
import { add, dist } from '../math.ts';
import { feet, hold, mix, reachTo, sitAt, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const PULLEY: Vec3 = [0, 2.12, 0.14];
const machine = latMachine({ seat: 0.42, thigh: { y: 0.572, z: 0.25 }, pulley: PULLEY });
const sit = (u: number) => sitAt(machine.seat, { z: -0.05, lean: mix(-7, -9, u), spine: mix(-2, -9, u), neck: mix(-8, 2, u) });
const blades = (u: number) => ({ up: mix(10, -8, u), back: mix(-2, 18, u) });
const grip = (bar: Vec3, u: number) => hold(bar, { width: 0.66, elbow: [0.1, -1, mix(0, -0.3, u)] });
const top = reachTo(sit(0), [0, 1.2, 0.02], [0, 1, 0], bar => grip(bar, 0), 9, blades(0)), low = torso(sit(1)).at(SPOT.barOnCollar);
/** バーとケーブルがつながる所。ケーブルが出た長さだけ、重りが上がる */
const tie = (bar: Vec3): Vec3 => add(bar, [0, 0.05, 0]), slack = dist(PULLEY, tie(top));

export const at: Motion = u => {
  const bar = mix(top, low, u);
  return {
    ...sit(u), blades: blades(u), legs: feet({ width: 0.36, z: 0.37, out: 12 }), arms: grip(bar, u),
    gear: [machine, latBar(bar), cable(tie(bar), PULLEY), weight(machine.stack, dist(PULLEY, tie(bar)) - slack)],
    touch: [{ part: 'hips', gear: machine.name }, { part: 'thigh', gear: machine.name }],
  };
};
