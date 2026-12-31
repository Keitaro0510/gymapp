// デッドリフト: 床のバーを、すねと太もものすぐ前を通して、立ち切るまで引く。膝を過ぎるまでは、背中の角度を保つ
import { barbell } from '../gear.ts';
import { hold, keys, mix, reachTo, stand, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const grip = (bar: Vec3) => hold(bar, { width: 0.52, elbow: [0.5, 0, -1], thumb: [-1, -0.09, 0] });

export const at: Motion = u => {
  const body = stand({
    width: 0.3, out: 14, spine: -4, neck: mix(-14, -2, u),
    bend: keys(u, [[0, 76], [0.2, 57.5], [0.4, 38], [0.6, 24.5], [0.8, 13.5], [0.92, 6], [1, 3]]),
    lean: keys(u, [[0, 69.9], [0.2, 68.4], [0.4, 64.5], [0.6, 56.5], [0.8, 38], [0.92, 18], [1, 2]]),
    hips: keys(u, [[0, -0.324], [0.2, -0.3], [0.4, -0.25], [0.6, -0.196], [0.8, -0.13], [0.92, -0.077], [1, -0.055]]),
  });
  const blades = { up: mix(-6, -3, u), back: mix(-10, 5, u) }, z = keys(u, [[0, 0.035], [0.2, 0.058], [0.4, 0.071], [0.5, 0.064], [0.6, 0.034], [0.8, 0.034], [1, 0.062]]);
  // 腕は伸ばしたまま。バーは肩からぶら下がり、すねと太もものすぐ前を通る
  const bar = reachTo(body, [0, torso(body).at(SPOT.shoulders)[1] - 0.45, z], [0, -1, 0], grip, 8, blades);
  return { ...body, blades, arms: grip(bar), gear: [barbell(bar)] };
};
