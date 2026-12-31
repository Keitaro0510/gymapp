// 懸垂: 手は棒の上で動かさず、先に肩を下げてから、肘を脇腹へ引き下ろす。棒の後ろを通って、あごが越える所まで。足首は後ろで組む
import { pullUpBar } from '../gear.ts';
import { aim, fromHands, hold, keys, mix, shouldersAt, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';

const Y = 2.3, rack = pullUpBar(Y);
const blades = (u: number) => ({ up: keys(u, [[0, 10], [0.3, -1], [0.65, -7], [1, -8]]), back: keys(u, [[0, 0], [0.3, 7], [0.65, 14], [1, 16]]) });
/** 前腕は、下では外へ、途中では内へ傾く。その半分は、手のひらの中で棒を斜めに渡して受ける（手首が横へ折れない） */
const arms = (u: number) => hold([0, Y, 0], { width: 0.63, elbow: [0.5, -1, 0.1], r: 0.016, thumb: [-1, keys(u, [[0, 0.13], [0.2, -0.1], [0.45, -0.2], [0.7, -0.17], [1, 0]]), 0] });
const shape = (u: number) => ({ lean: mix(-2, -8, u), spine: mix(-1, -11, u), neck: mix(-4, -6, u) });
const low = torso(fromHands(arms(0), [0, -1, 0], shape(0), 7, blades(0))).at(SPOT.shoulders);
const legs = { L: { thigh: aim(1), bend: 88, toward: [-0.3, 0, -1], ankle: -25 }, R: { thigh: aim(-1), bend: 73, toward: [0.3, 0, -1], ankle: -25 } } as const;

export const at: Motion = u => ({ ...shouldersAt(mix(low, [0, Y - 0.115, -0.16], u), shape(u)), blades: blades(u), arms: arms(u), legs, gear: [rack] });
