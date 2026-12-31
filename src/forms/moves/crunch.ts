// クランチ: 腰を床に付けたまま、背中を上から順に丸めて、肩甲骨が床から離れる所まで
import { mat } from '../gear.ts';
import { feet, lieOnFloor, mix, torso } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

/** 腰のすき間がなくなるように、骨盤を後ろへ傾けて寝る（背骨のいちばん下を丸めておく） */
const flat = lieOnFloor({ neck: 4, spine: [12, 4, -4] }), legs = feet({ width: 0.3, z: 0.46, out: 10 }), floor = mat(-0.4);

export const at: Motion = u => {
  const body = { ...flat, spine: [mix(12, 14, u), mix(4, 22, u), mix(-4, 14, u)] as Vec3, neck: mix(4, 20, u) }, { at: on, dir } = torso(body);
  return {
    ...body, legs, gear: [floor], touch: [{ part: 'hips', gear: '床' }],
    arms: { grip: on([0.125, 1.58, -0.095], 'head'), thumb: dir([-0.15, -1, 0.25], 'head'), elbow: dir([1, 0.2, 0], 'head'), close: 0.35, r: 0 },
  };
};
