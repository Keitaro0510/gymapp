// スミスインクラインプレス: 背もたれ30度。座面は低く、前を上げて、太ももの裏を乗せる（膝がお尻より高い）。バーは、鎖骨の少し下の真上を、まっすぐ上下する（スミスなので、弧にならない）
import { bench, smithBar, smithRack } from '../gear.ts';
import { feet, hold, keys, mix, reachTo, sitOn, torso } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const seat = bench({ back: 30, tilt: 18, height: 0.29, depth: 0.28 }), body = sitOn(seat, { spine: -13, neck: 4 }), blades = { back: 16, up: -4 }, legs = feet({ width: 0.4, z: body.hips[2] + 0.43, out: 16 });
/** 正面から見て、前腕は、上では外へ、途中では内へ傾く。手もバーに少し斜めに当てて、手首が横へ折れないようにする */
const tilt = (u: number) => keys(u, [[0, 0.18], [0.45, -0.1], [1, 0.02]]);
const grip = (bar: Vec3, u: number) => hold(bar, { width: 0.66, elbow: [0, -1, 0], wrist: 14, thumb: [-1, tilt(u), 0] });
const low = torso(body).at([0, 1.34, 0.138]), top = reachTo(body, low, [0, 1, 0], bar => grip(bar, 0), 9, blades), rack = smithRack(low[2], { top: top[1], low: low[1] });

export const at: Motion = u => {
  const bar = mix(top, low, u);
  return {
    ...body, blades, legs, arms: grip(bar, u), gear: [seat, rack, smithBar(bar)],
    touch: [{ part: 'back', gear: seat.name }, { part: 'hips', gear: seat.name }],
  };
};
