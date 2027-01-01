// ベントオーバーロウ: 前に倒した胴と膝は動かさず、肘を天井の方へ引き上げて、バーを膝の前から太ももに沿わせ、おへその少し上へ。
// バーはいつも足の甲の上にあり（重いバーを持っても、重心が足の裏の真ん中に残る）、肘の真下にぶら下がる
import { barbell } from '../gear.ts';
import { hold, keys, mix, reachTo, stand, torso } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const body = stand({ width: 0.33, out: 13, bend: 35, lean: 64, spine: -6, neck: -3, hips: -0.27 });
const blades = (u: number) => ({ back: keys(u, [[0, -6], [0.3, 7], [0.65, 17], [1, 20]]), up: mix(0, -4, u) });
/** 前腕は、正面から見ると、下では外へ、上では内へ傾く。その半分は、手のひらの中でバーを斜めに渡して受ける（手首が横へ折れない） */
const grip = (bar: Vec3, u: number) => hold(bar, { width: 0.59, elbow: [0.73, 0.41, -0.68], thumb: [-1, mix(-0.1, 0.1, u), 0] });
const low = reachTo(body, [0, 0.95, 0.057], [0, -1, 0], bar => grip(bar, 0), 8, blades(0)), top = torso(body).at([0, 1.08, 0.152], 'spine2');

export const at: Motion = u => {
  // 腕が伸びた所は、バーが少し上がるだけで肘が大きく曲がる。ゆっくり上げ始めて、肘が急に動き出さないようにする
  const t = (u * (1 + u)) / 2;
  // 前後は、膝のお皿を越えてから、太ももに沿って後ろへ
  const bar: Vec3 = [0, mix(low[1], top[1], t), keys(t, [[0, low[2]], [0.12, 0.058], [0.3, 0.044], [0.6, -0.001], [1, top[2]]])];
  return { ...body, blades: blades(u), arms: grip(bar, u), gear: [barbell(bar)] };
};
