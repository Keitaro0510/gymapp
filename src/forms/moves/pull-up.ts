// 懸垂: 手は棒の上で動かさず、先に肩だけを下げてから、肘を脇腹へ引き下ろす。体を少し後ろへよけて顔を棒の後ろに通し、あごが棒の上に出る所まで。足首は後ろで組む
import { pullUpBar } from '../gear.ts';
import { aim, fromHands, hold, keys, mix, shouldersAt, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';

const Y = 2.3, rack = pullUpBar(Y), PULL = 0.13; // PULL = 肘を曲げ始める所。それまでは、腕を伸ばしたまま、肩甲骨だけが下がる
const blades = (u: number) => ({ up: keys(u, [[0, 11], [0.2, -5], [0.6, -8], [1, -8]]), back: keys(u, [[0, 0], [0.2, 5], [0.65, 14], [1, 16]]) });
/** 前腕は、下では外へ、途中では内へ傾く。その半分は、手のひらの中で棒を斜めに渡して受ける（手首が横へ折れない） */
const arms = (u: number) => hold([0, Y, 0], { width: 0.63, elbow: [0.5, -1, 0.1], r: 0.016, thumb: [-1, keys(u, [[0, 0.13], [0.2, 0.08], [0.45, -0.2], [0.7, -0.17], [1, 0.05]]), 0] });
const shape = (u: number) => ({ lean: mix(-2, -8, u), spine: mix(-1, -11, u), neck: mix(-4, -6, u) });
/** 腕を伸ばしてぶら下がった所の、肩の高さ。肩甲骨が下がった分だけ、体が上がる */
const hang = (u: number) => torso(fromHands(arms(u), [0, -1, 0], shape(u), 7, blades(u))).at(SPOT.shoulders)[1];
/** 上がりぐあい。肘は伸びた所からは少し上がるだけで大きく曲がるので、ゆっくり動き出す */
const rise = (u: number) => { const v = Math.max(0, (u - PULL) / (1 - PULL)); return (1.12 * v ** 3) / (v * v + 0.12); };
/** 膝は軽く曲げて、左の足首を右の後ろで軽く組む。深く曲げると、斜め後ろからは、すねが真横へ折れて見える */
const legs = { L: { thigh: aim(5), bend: 33, toward: [-0.65, 0, -1], ankle: -25, out: 30 }, R: { thigh: aim(9), bend: 22, toward: [1, 0, -1], ankle: -25, out: 30 } } as const;

export const at: Motion = u => ({
  ...shouldersAt([0, mix(hang(u), Y - 0.06, rise(u)), keys(u, [[0, 0], [0.2, -0.004], [0.5, -0.09], [0.78, -0.158], [1, -0.13]])], shape(u)),
  blades: blades(u), arms: arms(u), legs, gear: [rack],
});
