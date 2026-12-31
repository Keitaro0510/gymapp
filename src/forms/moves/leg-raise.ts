// レッグレイズ: 床にあおむけに寝て、腰を床に付けたまま、そろえた脚を真上まで上げる
import { mat } from '../gear.ts';
import { aim, lieOnFloor, mix } from '../motion.ts';
import type { Motion } from '../motion.ts';

/** 腰のすき間がなくなるように、骨盤を後ろへ傾けて寝る（背骨のいちばん下を丸めておく） */
const flat = lieOnFloor({ neck: -4, spine: [12, 4, -4] }), floor = mat(-0.2);

export const at: Motion = u => {
  const lift = mix(5, 89, u); // 脚が、床から上がった角度
  return {
    ...flat, gear: [floor], touch: [{ part: 'back', gear: '床' }, { part: 'hips', gear: '床' }],
    // toward を少し外へ向けると、脚が内へ回って、左右のつま先がそろう
    legs: { thigh: aim(90 + lift, -3.7), bend: 4, toward: aim(lift, 12), ankle: -20 },
    arms: { upper: [0.17, -0.165, 1], bend: 6, toward: [0, 1, 0], turn: 180, wrist: 5, close: 0.1 },
  };
};
