// アブローラー: 膝をついて輪を握り、腰を丸めたまま、肩から膝までがほぼ一直線になる所まで前へ転がして戻す
import { WHEEL_R, abWheel, mat } from '../gear.ts';
import { SPOT, hold, kneel, mix, reachTo, torso } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

/** 膝とすねの下だけに敷くマット（輪は床の上を転がる） */
const floor = mat(-0.24, 0.8);
const grip = (at: Vec3) => hold(at, { width: 0.24, elbow: [0.4, 0.2, -1] });
/** 腰（いちばん下）の丸めは、始めから終わりまで変えない。休めの姿勢の体は腰が反っているので、23度丸めて、やっと平らに見える。伸びるにつれて、背中の上だけをまっすぐに近づける */
const spine = (u: number) => mix([23, 13, 2], [23, 9, -7], u);

export const at: Motion = u => {
  const body = kneel({ hip: mix(-4, 71, u), lean: mix(44, 55, u), spine: spine(u), neck: 5 });
  const wheel = reachTo(body, [0, WHEEL_R, torso(body).at(SPOT.shoulders)[2]], [0, 0, 1], grip, 9); // 肩の真下から前へ、腕が伸びる所
  return { ...body, arms: grip(wheel), gear: [abWheel(wheel), floor], touch: [{ part: 'knee', gear: '床' }] };
};
