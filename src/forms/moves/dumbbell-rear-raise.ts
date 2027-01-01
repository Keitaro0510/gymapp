// ダンベルリアレイズ: お尻から深く倒れたまま、胴は動かさず、肘の角度を変えずに、腕を肩の真横へ開く。手は、いつも肩の線の上（頭の方へも、お尻の方へも流れない）
import { DEG } from '../math.ts';
import { dumbbells, mix, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';

const body = stand({ width: 0.36, out: 10, bend: 22, lean: 77, spine: -2, neck: -5 });

export const at: Motion = u => {
  const a = mix(4, 88, u) * DEG, sin = Math.sin(a), cos = Math.cos(a);
  return {
    ...body, blades: { back: mix(-5, 8, u) }, gear: dumbbells,
    // 肘を軽く曲げた腕の形のまま、肩を軸に回す。前腕が頭の方へ出る分だけ、肘をお尻の方へ寄せて、手を肩の真下から真横まで、まっすぐ開く
    arms: { upper: [sin, -cos, -0.14], bend: 18, toward: [-0.64 * cos, -0.64 * sin, 0.77], turn: 54 },
  };
};
