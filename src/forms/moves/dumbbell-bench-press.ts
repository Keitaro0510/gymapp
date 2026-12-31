// ダンベルベンチプレス: 上は肩の真上で狭く、下は胸の横で広い。ダンベルは「ハの字」で、前腕を立てたまま下ろす
import { bench } from '../gear.ts';
import { dumbbells, feet, keys, lieOn } from '../motion.ts';
import type { Motion } from '../motion.ts';
import { shoulderOf } from '../rig.ts';

const flat = bench(), body = lieOn(flat.back, { spine: -14, neck: 6 }), blades = { back: 16, up: -4 }, [, y, z] = shoulderOf(body, [0.4, 1, 0], blades);

export const at: Motion = u => ({
  ...body, blades, legs: feet({ width: 0.56, z: 0.4, out: 20 }), gear: rig => [flat, ...dumbbells(rig)],
  arms: {
    grip: keys(u, [[0, [0.19, y + 0.602, z + 0.01]], [0.3, [0.29, y + 0.49, z + 0.05]], [0.6, [0.35, y + 0.365, z + 0.1]], [1, [0.355, y + 0.222, z + 0.16]]]),
    thumb: [-1, keys(u, [[0, 0], [0.35, -0.12], [1, 0]]), -0.5], elbow: [0, -1, 0], wrist: 8, r: 0.015,
  },
  touch: [{ part: 'hips', gear: flat.name }, { part: 'back', gear: flat.name }, { part: 'head', gear: flat.name }],
});
