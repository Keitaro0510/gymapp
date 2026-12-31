// レッグレイズ: 床にあおむけに寝て、腰を床に押し付けたまま、そろえた脚を真上まで上げる
import { mat } from '../gear.ts';
import { aim, lieOnFloor, mix } from '../motion.ts';
import type { Motion } from '../motion.ts';

const floor = mat(0.04);

export const at: Motion = u => {
  const lift = mix(5, 89, u); // 脚が、床から上がった角度
  return {
    // 脚が上がるにつれて、お腹で骨盤を後ろへ倒していく。お尻と肩甲骨は床に付いたまま、腰のすき間だけがなくなる。slide は、肩と手が床の上をすべらないようにする分
    ...lieOnFloor({ neck: mix(-4, -2, u), spine: mix([16, 3, -5], [24, 6, -12], u), slide: mix(0, -0.012, u) }),
    gear: [floor], touch: [{ part: 'back', gear: '床' }, { part: 'hips', gear: '床' }],
    // toward を少し外へ向けると、脚が内へ回って、左右のつま先がそろう
    legs: { thigh: aim(90 + lift, -3.7), bend: 4, toward: aim(lift, 12), ankle: -20 },
    arms: { upper: [0.125, -0.165, 1], bend: 6, toward: [0, 1, 0], turn: 180, wrist: 5, close: -0.22 },
  };
};
