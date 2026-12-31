// カーフレイズ: 低い台に足の指の付け根だけを乗せ、かかとを台より下まで下げてから、膝を伸ばしたまま高く上がる
import { calfBlock } from '../gear.ts';
import { hold, mix, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';

const block = calfBlock(0.12, 1.15);

export const at: Motion = u => ({
  // 膝はまっすぐのまま。足首から頭までを1本の線にして、重心が指の付け根に乗るだけ、前へ傾く
  ...stand({ width: 0.24, out: 8, bend: -3, y: 0.12, z: -0.045, heel: mix(-17, 36, u), hips: mix(-0.009, 0.005, u), lean: mix(6, 3, u), neck: mix(-5, -2, u) }),
  arms: hold(block.rail, { width: 0.42, elbow: [0.4, -1, -0.4], wrist: 10 }), gear: [block], touch: [{ part: 'foot', gear: block.name }],
});
