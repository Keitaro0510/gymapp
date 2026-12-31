// バーベルスクワット: バーは、足の真ん中の上をまっすぐ上下する
import { barbell } from '../gear.ts';
import { hold, mix, stand, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';

export const at: Motion = u => {
  const body = stand({ width: 0.42, out: 24, bend: mix(8, 122, u), lean: mix(9, 38, u), spine: -4, neck: mix(-4, -14, u), over: { point: SPOT.barOnBack, z: 0 } });
  const bar = torso(body).at(SPOT.barOnBack);
  return { ...body, blades: { back: 12 }, arms: hold(bar, { width: 0.76, elbow: [0.4, -1, -0.5], wrist: 20 }), gear: [barbell(bar)] };
};
