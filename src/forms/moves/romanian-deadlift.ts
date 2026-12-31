// ルーマニアンデッドリフト: 立った所から、膝を軽く曲げたまま、お尻を後ろへ引いて倒れる。膝の曲げは変えない。バーは、太もも・膝のすぐ前を通って、膝のすぐ下まで下りる
import { barbell } from '../gear.ts';
import { hold, keys, mix, reachTo, stand, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const grip = (bar: Vec3) => hold(bar, { width: 0.5, elbow: [0.5, 0, -1], thumb: [-1, -0.11, 0] });

export const at: Motion = u => {
  const body = stand({
    width: 0.28, out: 12, bend: mix(13, 15, u), lean: mix(3, 80, u), spine: -4, neck: mix(0, -14, u),
    hips: keys(u, [[0, -0.07], [0.2, -0.094], [0.4, -0.127], [0.6, -0.158], [0.8, -0.199], [0.9, -0.219], [1, -0.225]]),
  });
  const blades = { up: -3, back: mix(8, 4, u) };
  // 腕は伸ばしたまま、肩からぶら下げる。バーと脚のすき間は、ずっと 0〜2cm
  const z = keys(u, [[0, 0.058], [0.5, 0.031], [0.8, 0.021], [0.9, 0.016], [1, 0.006]]);
  const bar = reachTo(body, [0, torso(body).at(SPOT.shoulders)[1] - 0.45, z], [0, -1, 0], grip, 8, blades);
  return { ...body, blades, arms: grip(bar), gear: [barbell(bar)] };
};
