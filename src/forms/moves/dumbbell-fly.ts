// ダンベルフライ: 手のひらを向かい合わせ、肘の曲げを保ったまま、大きな弧で横へ開く
import { bench } from '../gear.ts';
import { aside, dumbbells, feet, lieOn, mix } from '../motion.ts';
import type { Motion } from '../motion.ts';

const flat = bench(), body = lieOn(flat.back, { spine: -14, neck: 6 }), blades = { back: 16, up: -4 };

export const at: Motion = u => ({
  ...body, blades, legs: feet({ width: 0.56, z: 0.4, out: 20 }), gear: rig => [flat, ...dumbbells(rig)],
  arms: { upper: aside(mix(166, 88, u), 13), bend: mix(20, 26, u), toward: [mix(-1, 0, u), 1, 0], turn: 0, r: 0.015 },
  touch: [{ part: 'hips', gear: flat.name }, { part: 'back', gear: flat.name }, { part: 'head', gear: flat.name }],
});
