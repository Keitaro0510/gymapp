// ベントオーバーロウ: 前に倒した胴と膝は動かさず、肘を天井とお尻の方へ引き上げて、バーを太ももの前からへその上へ
import { barbell } from '../gear.ts';
import { hold, keys, mix, reachTo, stand, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const body = stand({ width: 0.33, out: 13, bend: 23, lean: 58, spine: -6, neck: -12 });
const blades = (u: number) => ({ back: keys(u, [[0, -6], [0.3, 7], [0.65, 17], [1, 20]]), up: mix(0, -4, u) });
/** 下では前腕が外へ傾くので、その半分は、手のひらの中でバーを斜めに渡して受ける（手首が横へ折れない） */
const grip = (bar: Vec3, u: number) => hold(bar, { width: 0.53, elbow: [0.4, 0.6, -1], thumb: [-1, mix(-0.08, 0, u), 0] });
const low = reachTo(body, [0, 0.95, 0.155], [0, -1, 0], bar => grip(bar, 0), 8, blades(0)), top = torso(body).at(SPOT.barOnBelly, 'spine2');

export const at: Motion = u => {
  // 腕が伸びた所は、バーが少し上がるだけで肘が大きく曲がる。ゆっくり上げ始めて、肘が急に動き出さないようにする
  const bar = mix(low, top, (u * (1 + u)) / 2);
  return { ...body, blades: blades(u), arms: grip(bar, u), gear: [barbell(bar)] };
};
