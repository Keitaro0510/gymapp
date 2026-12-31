// ルーマニアンデッドリフト: 立った所から、膝を軽く曲げたまま、お尻を後ろへ引いて倒れる。バーは、太もも・膝・すねのすぐ前を、すねの上のほうまで下りる
import { barbell } from '../gear.ts';
import { hold, keys, mix, reachTo, stand, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const grip = (bar: Vec3) => hold(bar, { width: 0.5, elbow: [0.5, 0, -1], thumb: [-1, -0.11, 0] });

export const at: Motion = u => {
  const body = stand({
    width: 0.28, out: 12, bend: mix(8, 23, u), lean: mix(3, 80, u), spine: -4, neck: mix(0, -14, u),
    hips: keys(u, [[0, -0.045], [0.2, -0.098], [0.4, -0.15], [0.6, -0.2], [0.8, -0.241], [1, -0.266]]),
  });
  const blades = { up: -3, back: mix(8, 4, u) };
  // 腕は伸ばしたまま、肩からぶら下げる。バーと脚のすき間は、ずっと 0〜2cm
  const z = keys(u, [[0, 0.071], [0.2, 0.038], [0.4, 0.017], [0.6, 0.005], [0.7, 0.003], [0.82, 0.022], [1, 0.012]]);
  const bar = reachTo(body, [0, torso(body).at(SPOT.shoulders)[1] - 0.45, z], [0, -1, 0], grip, 8, blades);
  return { ...body, blades, arms: grip(bar), gear: [barbell(bar)] };
};
