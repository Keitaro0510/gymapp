// ブルガリアンスクワット: 後ろ足の甲をベンチに乗せ、ダンベルを両手に持って、前の太ももが床と平行になるまで、ほぼ真下へしゃがむ
import { crossBench } from '../gear.ts';
import { add } from '../math.ts';
import { armsDown, dumbbells, mix } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { LegPlant } from '../rig.ts';

const box = crossBench({ z: -0.73 }), front: LegPlant = { sole: [0.1, 0, 0.16], out: 6 };
/** 後ろ足は、甲を台の上に寝かせる（足の裏が、上と後ろを向く） */
const rear: LegPlant = { sole: add(box.edge, [-0.11, 0.069, -0.04]), up: [0, -0.87, 0.5], toe: [0, -0.5, -0.87], out: 0, knee: [0, -0.7, 1] };

export const at: Motion = u => ({
  hips: [0, mix(0.862, 0.49, u), mix(-0.06, -0.16, u)], lean: mix(5, 20, u), spine: -4, neck: mix(0, -12, u),
  arms: armsDown({ out: 9, front: -4, turn: 88 }), legs: { L: front, R: rear },
  gear: rig => [box, ...dumbbells(rig)], touch: [{ part: 'foot', gear: box.name, side: 'R' }],
});
