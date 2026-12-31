// デッドリフト: 床のバーを、すねと太もものすぐ前を通して、立ち切るまで引く。膝を過ぎるまでは、背中の角度を保つ
import { barbell } from '../gear.ts';
import { hold, keys, mix, reachTo, stand, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const grip = (bar: Vec3) => hold(bar, { width: 0.52, elbow: [0.5, 0, -1], thumb: [-1, -0.09, 0] });

export const at: Motion = u => {
  const body = stand({
    width: 0.3, out: 14, spine: -4, neck: mix(-14, -2, u),
    bend: keys(u, [[0, 82], [0.15, 63.1], [0.3, 46.7], [0.45, 30.2], [0.6, 21.4], [0.75, 14.5], [0.9, 8], [1, 3]]),
    lean: keys(u, [[0, 65], [0.15, 64.8], [0.3, 64.2], [0.45, 62.3], [0.6, 57.6], [0.75, 47.1], [0.9, 27.2], [1, 2]]),
    hips: keys(u, [[0, -0.332], [0.15, -0.35], [0.3, -0.317], [0.45, -0.267], [0.6, -0.187], [0.75, -0.132], [0.9, -0.089], [1, -0.065]]),
  });
  const blades = { up: mix(-6, -3, u), back: mix(-10, 5, u) }, z = keys(u, [[0, 0.04], [0.5, 0.04], [1, 0.053]]);
  // 腕は伸ばしたまま。バーは肩からぶら下がり、すねと太もものすぐ前を通る
  const bar = reachTo(body, [0, torso(body).at(SPOT.shoulders)[1] - 0.45, z], [0, -1, 0], grip, 8, blades);
  return { ...body, blades, arms: grip(bar), gear: [barbell(bar)] };
};
