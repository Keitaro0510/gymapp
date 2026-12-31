// アブローラー: 膝をついて輪を握り、腰を反らさずに、体がほぼまっすぐになる所まで前へ転がして戻す
import { WHEEL_R, abWheel, mat } from '../gear.ts';
import { SPOT, hold, kneel, mix, reachTo, torso } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

/** 膝とすねの下だけに敷くマット（輪は床の上を転がる） */
const floor = mat(-0.24, 0.8);
const grip = (at: Vec3) => hold(at, { width: 0.24, elbow: [0.4, 0.2, -1] });

export const at: Motion = u => {
  const body = kneel({ hip: mix(-4, 60, u), lean: mix(50, 76, u), spine: mix(34, 10, u), neck: 5 });
  const wheel = reachTo(body, [0, WHEEL_R, torso(body).at(SPOT.shoulders)[2]], [0, 0, 1], grip, 9); // 肩の真下から前へ、腕が伸びる所
  return { ...body, arms: grip(wheel), gear: [abWheel(wheel), floor], touch: [{ part: 'knee', gear: '床' }] };
};
