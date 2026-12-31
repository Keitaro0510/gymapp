// カーフレイズ: 低い台に足の指の付け根だけを乗せ、かかとを台より下まで下げてから、膝を伸ばしたまま高く上がる
import { calfBlock } from '../gear.ts';
import { hold, mix, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';

const block = calfBlock();

export const at: Motion = u => ({
  ...stand({ width: 0.24, out: 8, bend: 3, y: 0.12, z: -0.02, heel: mix(-10, 36, u), hips: 0.03 }),
  arms: hold(block.rail, { width: 0.42, elbow: [0.4, -1, -0.4], wrist: 10 }), gear: [block], touch: [{ part: 'foot', gear: block.name }],
});
