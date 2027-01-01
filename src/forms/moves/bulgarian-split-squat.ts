// ブルガリアンスクワット: 後ろ足の甲をベンチに乗せ、ダンベルを両手に持って、前の太ももが床と平行になるまで、ほぼ真下へしゃがむ
import { crossBench } from '../gear.ts';
import { add } from '../math.ts';
import { armsDown, dumbbells, feet, keys, mix, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { LegPlant } from '../rig.ts';

const box = crossBench({ z: -0.73 }), front = { width: 0.2, out: 6, z: 0.16 };
/** 後ろ足は、甲を台の上に寝かせる（足の裏が、上と後ろを向く） */
const rear: LegPlant = { sole: add(box.edge, [-0.11, 0.069, -0.04]), up: [0, -0.87, 0.5], toe: [0, -0.5, -0.87], out: 0, knee: [0, -0.7, 1] };

export const at: Motion = u => ({
  // 腰の高さは、前の膝の曲げで決める。立った所では、前の脚でほぼ立ちきる。途中は、腰が同じ速さで下りる値
  ...stand({ ...front, bend: keys(u, [[0, 4], [0.25, 45], [0.5, 71], [0.75, 89.5], [1, 104]]), hips: mix(-0.05, -0.16, u), lean: mix(5, 20, u), spine: -4, neck: mix(0, -12, u) }),
  arms: armsDown({ out: 9, front: -4, turn: 88 }), legs: { L: feet(front), R: rear },
  gear: rig => [box, ...dumbbells(rig)], touch: [{ part: 'foot', gear: box.name, side: 'R' }],
});
