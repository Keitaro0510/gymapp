// バーベルカール: 肩幅で下から握り、肘を体の横に置いたまま、鎖骨の前まで巻き上げる。バーは、肘を中心にした円の上を動く
import { barbell } from '../gear.ts';
import { add, scale } from '../math.ts';
import { aim, barOf, hold, mix, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';

const body = stand({ width: 0.3, out: 14, bend: 7, lean: 2 }), blades = { back: 6, up: -2 };
/** 手首を少し甲の側へ。0 のままだと、指を巻いた手が、前腕より体の側へ巻きこんで見える */
const wrist = 8;

export const at: Motion = u => {
  const front = mix(2, 12, u), bend = mix(16, 130, u), bar = barOf(body, { upper: aim(front, 8), bend, toward: [0, 0, 1], turn: 0, wrist }, blades);
  // 手はバーに 5度だけななめに置く。まっすぐ当てると、手首が小指の側へ折れる
  const thumb = add([1, 0, 0], scale(aim(front + bend), -0.09));
  return { ...body, blades, arms: hold(bar, { width: 0.44, style: 'under', thumb, elbow: [0.1, -1, -0.5], wrist }), gear: [barbell(bar, { plate: 0.14 })] };
};
