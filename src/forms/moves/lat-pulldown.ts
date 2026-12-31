// ラットプルダウン: 胸を張って少し後ろに傾けた胴は、始めから終わりまで動かさない。先に肩だけを下げてから、肘をわきへ引き下ろし、バーを鎖骨の少し下まで下ろす
import { cable, latBar, latMachine, weight } from '../gear.ts';
import { add, dist } from '../math.ts';
import { feet, hold, keys, mix, reachTo, sitAt, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const PULLEY: Vec3 = [0, 2.12, 0.14], PULL = 0.13; // PULL = 肘を曲げ始める所。それまでは、腕を伸ばしたまま、肩甲骨だけが下がる
const machine = latMachine({ seat: 0.42, thigh: { y: 0.572, z: 0.25 }, pulley: PULLEY });
const body = sitAt(machine.seat, { z: -0.05, lean: -8, spine: -6 });
const blades = (u: number) => ({ up: keys(u, [[0, 10], [0.2, -5], [0.6, -8], [1, -8]]), back: keys(u, [[0, -2], [0.2, 4], [0.65, 14], [1, 18]]) });
/** 前腕は、上と下では外へ、途中では内へ傾く。その半分は、手のひらの中でバーを斜めに渡して受ける（手首が横へ折れない） */
const grip = (bar: Vec3, u: number) => hold(bar, { width: 0.66, elbow: [0.1, -1, mix(0, -0.06, u)], thumb: [-1, keys(u, [[0, 0.16], [0.2, 0.13], [0.45, -0.05], [0.65, -0.09], [0.85, 0.02], [1, 0.19]]), 0] });
/** 腕を伸ばしたときの、バーの所。肩甲骨が下がった分だけ、バーも下がる */
const top = (u: number) => reachTo(body, [0, 1.2, 0.02], [0, 1, 0], bar => grip(bar, u), 9, blades(u));
const low = add(torso(body).at(SPOT.barOnCollar), [0, -0.006, 0.02]);
/** 下ろしぐあい。肘は伸びた所からは少し下ろすだけで大きく曲がるので、ゆっくり動き出す */
const pull = (u: number) => { const v = Math.max(0, (u - PULL) / (1 - PULL)); return (1.12 * v ** 3) / (v * v + 0.12); };
/** バーとケーブルがつながる所。ケーブルが出た長さだけ、重りが上がる */
const tie = (bar: Vec3): Vec3 => add(bar, [0, 0.05, 0]), slack = dist(PULLEY, tie(top(0)));

export const at: Motion = u => {
  const bar = mix(top(u), low, pull(u));
  return {
    ...body, blades: blades(u), legs: feet({ width: 0.36, z: 0.37, out: 12 }), arms: grip(bar, u),
    gear: [machine, latBar(bar), cable(tie(bar), PULLEY), weight(machine.stack, dist(PULLEY, tie(bar)) - slack)],
    touch: [{ part: 'hips', gear: machine.name }, { part: 'thigh', gear: machine.name }],
  };
};
