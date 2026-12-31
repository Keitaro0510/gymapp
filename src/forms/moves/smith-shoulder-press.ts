// スミスショルダープレス: 背もたれに座り、頭の上で腕を伸ばした所から、顔のすぐ前を通して、あごの高さまで下ろす。バーは上下だけに動く
import { bench, smithBar, smithRack } from '../gear.ts';
import { feet, hold, keys, mix, reachTo, sitOn, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const seat = bench({ back: 82 }), body = sitOn(seat, { spine: -8 }), blades = (u: number) => ({ back: 6, up: mix(8, -2, u) });
// 肘は、いつもバーの下。前腕が左右へ傾く分の半分は、手のひらの中でバーを斜めに渡して、手首を折らない
const grip = (bar: Vec3, u: number) => hold(bar, { width: 0.63, elbow: [0.5, -1, 0.3], wrist: 12, thumb: [-1, keys(u, [[0, 0.15], [0.5, -0.1], [1, 0]]), 0] });
const [, y, z] = torso(body).at(SPOT.shoulders), low: Vec3 = [0, y + 0.135, z + 0.135];
const top = reachTo(body, low, [0, 1, 0], bar => grip(bar, 0), 9, blades(0)), rack = smithRack(low[2], { top: top[1], low: low[1] });

export const at: Motion = u => {
  const bar = mix(top, low, u);
  return {
    ...body, neck: keys(u, [[0, -2], [0.6, -8], [1, -6]]), // 顔の前を通る間は、あごを少し上げてよける
    blades: blades(u), legs: feet({ width: 0.46, z: body.hips[2] + 0.42, out: 16 }), arms: grip(bar, u),
    gear: [seat, rack, smithBar(bar)], touch: [{ part: 'back', gear: seat.name }, { part: 'hips', gear: seat.name }],
  };
};
