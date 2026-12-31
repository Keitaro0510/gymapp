// ダンベルショルダープレス: 背もたれに座り、耳の横から頭の上へ押し上げる。前腕はいつも縦で、手は「ハ」の字に、上へ行くほど少し寄る
import { bench } from '../gear.ts';
import { add, addScaled } from '../math.ts';
import { aside, dumbbells, feet, keys, mix, sitOn } from '../motion.ts';
import type { Motion } from '../motion.ts';
import { shoulderOf, SIZE } from '../rig.ts';

const seat = bench({ back: 82 }), body = sitOn(seat, { spine: -8, neck: -3 });

export const at: Motion = u => {
  // 肘の通る弧（真横より少し前）を先に決めて、手をその真上に置く
  const blades = { back: 6, up: mix(-2, 8, u) }, upper = aside(mix(54, 168, u), mix(18, 28, u)), elbow = addScaled(shoulderOf(body, upper, blades), upper, SIZE.upperArm);
  const grip = add(elbow, [keys(u, [[0, -0.02], [0.4, -0.04], [1, 0.01]]), 0.327, mix(0.02, 0.005, u)]);
  return {
    ...body, blades, legs: feet({ width: 0.46, z: body.hips[2] + 0.42, out: 16 }), arms: { grip, thumb: [-1, 0, -0.1], elbow: upper, wrist: 8, r: 0.015 },
    gear: rig => [seat, ...dumbbells(rig)], touch: [{ part: 'back', gear: seat.name }, { part: 'hips', gear: seat.name }],
  };
};
