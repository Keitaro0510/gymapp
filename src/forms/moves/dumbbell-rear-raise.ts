// ダンベルリアレイズ: お尻から深く倒れたまま、胴は動かさず、肘の角度を変えずに、腕を肩の真横へ開く。手は、耳の横（お尻の方へ流れない）
import { aside, dumbbells, mix, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';

const body = stand({ width: 0.36, out: 10, bend: 22, lean: 77, spine: -2, neck: -5 });

export const at: Motion = u => ({
  ...body, blades: { back: mix(-5, 8, u) }, gear: dumbbells,
  arms: { upper: aside(mix(-1, 88, u), 0), bend: 18, toward: [0, -0.7, 1], turn: mix(90, 58, u) }, // 手のひらは、向かい合わせ → 下
});
