// ダンベルサイドレイズ: 肘を軽く曲げたまま、真横より少し前寄りの面で、肩の高さまで上げる
import { aside, dumbbells, mix, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';

const body = stand({ width: 0.28, out: 14, bend: 14, lean: 6, neck: -4 });

export const at: Motion = u => ({
  ...body, blades: { back: 4 },
  arms: { upper: aside(mix(12, 86, u), 24), bend: 18, toward: [0, 0.2, 1], turn: 84 },
  gear: dumbbells,
});
