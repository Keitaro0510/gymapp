// アップライトロウ: 立って、バーを体のすぐ前に沿って引き上げる。肘が先に斜め上の外へ動き、手はいつも肘の下。肘が肩の高さに来たら止める
import { barbell } from '../gear.ts';
import { hold, keys, mix, reachTo, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

// お尻を締めて、骨盤を少し後ろへ寝かせる（お腹が前へ出ないので、バーが体に沿って、ほぼ真上へ上がる）
const body = stand({ width: 0.36, out: 13, bend: 8, lean: -5, spine: [6, 4, -5] }), blades = (u: number) => ({ up: mix(-2, 8, u) });
// 前腕が内へ傾く分の半分は、手のひらの中でバーを斜めに渡して、手首を小指の側へ折りすぎない
const grip = (bar: Vec3, u: number) => hold(bar, { width: 0.48, elbow: [1, mix(0, 0.5, u), mix(0.1, 0.24, u)], thumb: [-1, keys(u, [[0, 0.04], [0.3, 0.23], [1, 0.32]]), 0] });
const low = reachTo(body, [0, 1.2, 0.126], [0, -1, 0], bar => grip(bar, 0), 10, blades(0));

export const at: Motion = u => {
  const bar: Vec3 = [0, mix(low[1], 1.145, u), keys(u, [[0, 0.126], [0.4, 0.129], [0.7, 0.134], [1, 0.15]])]; // 太もも・お腹・胸の前を、すれすれに（すき間 1cm 前後）
  return { ...body, blades: blades(u), arms: grip(bar, u), gear: [barbell(bar)] };
};
