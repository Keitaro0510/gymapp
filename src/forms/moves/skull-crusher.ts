// スカルクラッシャー: あおむけで上腕を立てたまま、肘から先だけを曲げて、バーを額の少し後ろへ下ろす
import { bench, EZ_GRIP, ezBar } from '../gear.ts';
import { qAxis, qRot, scale, sub } from '../math.ts';
import { aim, barOf, feet, hold, lieOn, mix } from '../motion.ts';
import type { Motion } from '../motion.ts';

const flat = bench(), body = lieOn(flat.back, { spine: -8, neck: 4 }), blades = { back: 8 }, G = EZ_GRIP.narrow;

export const at: Motion = u => {
  const front = mix(186, 188, u), bend = mix(14, 116, u), hand = barOf(body, { upper: aim(front, 2), bend, toward: [0, 0, -1], turn: 180 }, blades);
  // バーの W の形の面を、手のひらの面にそろえる
  const q = qAxis([1, 0, 0], 270 - front - bend), bar = sub(hand, qRot(q, [0, G.y, 0]));
  return {
    ...body, blades, legs: feet({ width: 0.5, z: 0.42, out: 18 }), arms: hold(hand, { width: G.x * 2, thumb: qRot(q, scale(G.thumb, -1)), elbow: [0.1, 1, 0.5] }),
    gear: [flat, ezBar(bar, q)], touch: [{ part: 'back', gear: flat.name }, { part: 'hips', gear: flat.name }],
  };
};
