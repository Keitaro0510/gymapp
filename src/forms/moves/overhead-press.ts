// オーバーヘッドプレス: 立ったまま、鎖骨のすぐ上から頭の上へ押す。胴はほぼ立てたまま。あごを引いて顔だけでバーをよけ、額を過ぎたら頭を腕の間へ戻す
import { barbell } from '../gear.ts';
import { add } from '../math.ts';
import { hold, keys, mix, reachTo, stand, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

// お尻とお腹を締めた胴: 骨盤を少し後ろへ寝かせて腰を伸ばし、胸だけを張る（腰を反らせて押す形に見せない）
const pose = (u: number) => stand({
  width: 0.28, out: 12, bend: 3, spine: [6, 4, -5], lean: keys(u, [[0.32, -8], [0.7, -6.3], [1, -6]]), hips: keys(u, [[0.32, -0.038], [0.7, -0.027], [1, -0.027]]),
  neck: [keys(u, [[0.3, -20], [0.65, 0], [1, 2]]), keys(u, [[0.3, 12], [0.65, 0], [1, 3]])],
});
// 肘は、バーの下で少し前と外。前腕が左右へ傾く分の半分は、手のひらの中でバーを斜めに渡して、手首を折らない
const grip = (bar: Vec3, u: number) => hold(bar, {
  width: 0.54, wrist: mix(18, 10, u), thumb: [-1, keys(u, [[0, 0.02], [0.1, -0.14], [0.4, -0.25], [0.7, -0.24], [1, 0.12]]), 0],
  elbow: keys(u, [[0, [1.3, -1, 1]], [0.4, [1, -0.8, 0.8]], [0.7, [1, -0.4, 0.65]], [1, [1, 0, 0.4]]] as [number, Vec3][]),
});
const blades = (u: number) => ({ up: mix(-3, 18, u), back: mix(6, 0, u) });
const low = add(torso(pose(0)).at(SPOT.shoulders), [0, 0.084, 0.087]), top = reachTo(pose(1), [0, 1.5, 0], [0, 1, 0], bar => grip(bar, 1), 9, blades(1));
export const at: Motion = u => {
  const bar = add(mix(low, top, u), [0, 0, keys(u, [[0, 0], [0.06, 0.016], [0.17, 0.027], [0.5, 0.01], [1, 0]])]); // あごと鼻の先を、1cm あけて通る
  return { ...pose(u), blades: blades(u), arms: grip(bar, u), gear: [barbell(bar)] };
};
