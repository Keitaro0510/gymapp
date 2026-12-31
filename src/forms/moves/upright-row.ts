// アップライトロウ: 立って、バーを体のすぐ前に沿って引き上げる。肘が先に斜め上の外へ動き、手はいつも肘の下。肘が肩の高さに来たら止める
import { barbell } from '../gear.ts';
import { hold, keys, mix, reachTo, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const body = stand({ width: 0.36, out: 13, bend: 8, lean: 3, spine: -4 }), blades = (u: number) => ({ up: mix(-2, 8, u) });
// 前腕が内へ傾く分の半分は、手のひらの中でバーを斜めに渡して、手首を小指の側へ折りすぎない
const grip = (bar: Vec3, u: number) => hold(bar, { width: 0.48, elbow: [1, mix(0, 0.5, u), mix(0.1, 0.24, u)], thumb: [-1, keys(u, [[0, 0.04], [0.3, 0.23], [1, 0.32]]), 0] });
const low = reachTo(body, [0, 1.2, 0.115], [0, -1, 0], bar => grip(bar, 0), 10, blades(0)), high: Vec3 = [0, 1.145, 0.168];

export const at: Motion = u => {
  const bar = mix(low, high, u);
  return { ...body, blades: blades(u), arms: grip(bar, u), gear: [barbell(bar)] };
};
