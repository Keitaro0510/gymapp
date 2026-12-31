// EZバーカール: バーの外側の斜めの所を、下から握る。肘を体の横に置き、バーは前腕と一緒に回しながら、鎖骨の前まで巻き上げる
import { ezBar, EZ_GRIP } from '../gear.ts';
import { qAxis, qRot, sub } from '../math.ts';
import { aim, barOf, hold, mix, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';

const body = stand({ width: 0.3, out: 14, bend: 7, lean: 2 }), blades = { back: 6, up: -2 }, G = EZ_GRIP.wide;
/** 手首を少し甲の側へ。0 のままだと、指を巻いた手が、前腕より体の側へ巻きこんで見える */
const wrist = 10;

export const at: Motion = u => {
  const front = mix(6.5, 12, u), bend = mix(6, 130, u), hand = barOf(body, { upper: aim(front, 5), bend, toward: [0, 0, 1], turn: 0, wrist }, blades);
  // バーの W の形の面を、手のひらの面にそろえる
  const q = qAxis([1, 0, 0], 90 - front - bend + wrist), bar = sub(hand, qRot(q, [0, G.y, 0]));
  return { ...body, blades, arms: hold(hand, { width: G.x * 2, thumb: qRot(q, G.thumb), elbow: [0.15, -1, -0.5], wrist }), gear: [ezBar(bar, q)] };
};
