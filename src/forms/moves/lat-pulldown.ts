// ラットプルダウン: 胸を張って少し後ろに傾けた胴のまま、肘を下と後ろへ引いて、バーを鎖骨の下まで下ろす
import { cable, latBar, latMachine } from '../gear.ts';
import { feet, hold, mix, reachTo, sitAt, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const PULLEY: Vec3 = [0, 2.12, 0.14];
const machine = latMachine({ seat: 0.42, thigh: { y: 0.572, z: 0.25 }, pulley: PULLEY });
const sit = (u: number) => sitAt(machine.seat, { z: -0.05, lean: mix(-8, -14, u), spine: mix(-4, -12, u), neck: mix(-6, 4, u) });
const blades = (u: number) => ({ up: mix(10, -8, u), back: mix(-2, 18, u) });
const grip = (bar: Vec3, u: number) => hold(bar, { width: 0.66, elbow: [0.1, -1, mix(0, -0.3, u)] });
const top = reachTo(sit(0), [0, 1.2, 0.02], [0, 1, 0], bar => grip(bar, 0), 9, blades(0)), low = torso(sit(1)).at(SPOT.barOnCollar);

export const at: Motion = u => {
  const bar = mix(top, low, u);
  return {
    ...sit(u), blades: blades(u), legs: feet({ width: 0.36, z: 0.37, out: 12 }), arms: grip(bar, u),
    gear: [machine, latBar(bar), cable([0, bar[1] + 0.05, bar[2]], PULLEY)],
    touch: [{ part: 'hips', gear: machine.name }, { part: 'thigh', gear: machine.name }],
  };
};
