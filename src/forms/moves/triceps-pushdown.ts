// トライセプスプレスダウン: 肘を体の横で止めたまま、バーを太ももの前まで押し下げる。バーは、肘を中心にした円の上を動く
import { cableBar } from '../gear.ts';
import { cableStation } from '../machines.ts';
import { add } from '../math.ts';
import { aim, barOf, hold, mix, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

/** 股関節から少し前へ倒す（この体は、lean 0 でも胴が 3度うしろへ傾いて見える。10 で、見た目は 7度）。重りに引かれず、バーが太ももに当たる前に押しきれる */
const body = stand({ width: 0.3, out: 12, bend: 14, lean: 10, neck: -6 }), blades = { up: -6, back: 4 }, wrist = 6;
const barAt = (u: number) => barOf(body, { upper: aim(5), bend: mix(100, 10, u), toward: [0, 0, 1], turn: 180, wrist }, blades), tie = (bar: Vec3): Vec3 => add(bar, [0, 0.05, 0]);
const station = cableStation([0, 2.05, barAt(0)[2] + 0.08], tie(barAt(0)));

export const at: Motion = u => {
  const bar = barAt(u);
  return { ...body, blades, arms: hold(bar, { width: 0.34, elbow: [0.2, -1, -0.6], wrist }), gear: [cableBar(bar), ...station(tie(bar))] };
};
