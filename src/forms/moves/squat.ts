// バーベルスクワット: バーを肩の後ろに担いで立ち、太ももが床と平行になるまでしゃがむ。バーは、足の真ん中の上をまっすぐ上下する
import { barbell } from '../gear.ts';
import { hold, keys, mix, stand, torso, SPOT } from '../motion.ts';
import type { Motion } from '../motion.ts';

export const at: Motion = u => {
  const body = stand({
    width: 0.42, out: 24, bend: mix(3, 120, u), lean: keys(u, [[0, 9], [0.6, 31], [1, 40]]), spine: mix(-1, -4, u), neck: mix(-5, -16, u),
    over: { point: SPOT.barOnBack, z: mix(-0.02, -0.008, u) },
  });
  const { at: spot, dir } = torso(body), bar = spot(SPOT.barOnBack);
  // 手幅は肩幅より少し広く。前腕が外へ傾く分の半分は、手のひらの中でバーを斜めに渡して、手首を折らない。胴が倒れても、腕と胴の形は変わらない
  const arms = hold(bar, { width: 0.66, elbow: dir([1.6, -1, -0.4]), wrist: 28, thumb: [-1, 0.24, 0] });
  return { ...body, blades: { back: 12, up: -4 }, arms, gear: [barbell(bar)] };
};
