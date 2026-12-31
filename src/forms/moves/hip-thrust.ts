// ヒップスラスト: 肩甲骨の下の端をベンチの角に当てて支点にし、肩から膝までが一直線になるまで、バーベルを乗せたお尻を上げる
import { BAR_PAD_R, barbell, crossBench } from '../gear.ts';
import { add } from '../math.ts';
import { SPOT, feet, hold, mix } from '../motion.ts';
import type { Motion } from '../motion.ts';
import { pinTorso, torso } from '../rig.ts';

const box = crossBench({ height: 0.4, z: -0.145 }), legs = feet({ width: 0.36, z: 0.825, out: 18 });
const [, HY, HZ] = SPOT.barOnHips, thick = BAR_PAD_R - 0.014; // バーに巻いた筒の分だけ離す

export const at: Motion = u => {
  const body = pinTorso({ lean: mix(-50, -88, u), spine: mix(4, 0, u), neck: mix(16, 34, u) }, SPOT.bladeTips, add(box.edge, [0, 0, mix(0.005, -0.025, u)]));
  const { at: spot, dir } = torso(body);
  // バーは、足の付け根のくぼみに乗ったまま。始めは太ももに押されて、筒が少しだけお腹の側へ寄る
  const bar = spot([0, HY + mix(0.015, 0, u), HZ + thick], 'pelvis');
  return {
    ...body, legs, arms: hold(bar, { width: 0.66, elbow: dir([0.6, 0, -1]) }), gear: [box, barbell(bar, { pad: true })],
    touch: [{ part: 'back', gear: box.name }, { part: 'hips', gear: 'バーベル' }],
  };
};
