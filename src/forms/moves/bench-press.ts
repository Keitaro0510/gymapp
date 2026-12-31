// ベンチプレス: 肩甲骨を寄せて胸を張ったまま、バーを胸の下のほうへ下ろし、肩の真上へ弧を描いて上げる
import { barbell, bench } from '../gear.ts';
import { feet, hold, lieOn, mix, reachTo, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';
import { shoulderOf } from '../rig.ts';
import type { Vec3 } from '../skeleton.ts';

const flat = bench(), body = lieOn(flat.back, { spine: -16, neck: 6 }), blades = { back: 18, up: -4 };
const grip = (bar: Vec3) => hold(bar, { width: 0.75, elbow: [0, -1, 0], wrist: 20 });
const chest = torso(body).at(SPOT.barOnChest);
const top = reachTo(body, [0, 0.8, shoulderOf(body, [0.4, 1, 0], blades)[2]], [0, 1, 0], grip, 9, blades);

export const at: Motion = u => {
  const bar: Vec3 = [0, mix(top[1], chest[1], u), mix(top[2], chest[2], u ** 1.6)];
  return {
    ...body, blades, legs: feet({ width: 0.56, z: 0.4, out: 22 }), arms: grip(bar), gear: [flat, barbell(bar)],
    touch: [{ part: 'hips', gear: flat.name }, { part: 'back', gear: flat.name }, { part: 'head', gear: flat.name }],
  };
};
