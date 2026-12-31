// オーバーヘッドプレス: 立ったまま、鎖骨の上から頭の上へ押す。バーは足の真ん中の上をまっすぐ。顔と胴のほうが後ろへよけて、額を過ぎたら戻る
import { barbell } from '../gear.ts';
import { hold, keys, mix, reachTo, stand, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const pose = (u: number) => stand({
  width: 0.28, out: 12, bend: 3, lean: keys(u, [[0, -4.5], [0.4, -4.5], [0.7, 1], [1, 2]]), spine: mix(-4, -2, u),
  neck: keys(u, [[0, -7], [0.4, -9], [0.7, 2], [1, 4]]), hips: keys(u, [[0, -0.025], [0.4, -0.025], [0.7, 0], [1, 0]]),
});
// 肘は、バーの下で少し前と外。前腕が左右へ傾く分の半分は、手のひらの中でバーを斜めに渡して、手首を折らない
const grip = (bar: Vec3, u: number) => hold(bar, {
  width: 0.54, wrist: mix(18, 10, u), thumb: [-1, keys(u, [[0, 0.13], [0.4, -0.24], [0.7, -0.24], [1, 0.12]]), 0],
  elbow: keys(u, [[0, [0.6, -1, 0.65]], [0.4, [1, -0.8, 0.8]], [0.7, [1, -0.4, 0.65]], [1, [1, 0, 0.4]]] as [number, Vec3][]),
});
const blades = (u: number) => ({ up: mix(2, 18, u) }), collar = torso(pose(0)).at(SPOT.barOnCollar);
const low: Vec3 = [0, collar[1] + 0.075, collar[2] + 0.003], top = reachTo(pose(1), [0, 1.5, 0.02], [0, 1, 0], bar => grip(bar, 1), 9, blades(1));

export const at: Motion = u => {
  const bar = mix(low, top, u);
  return { ...pose(u), blades: blades(u), arms: grip(bar, u), gear: [barbell(bar)] };
};
