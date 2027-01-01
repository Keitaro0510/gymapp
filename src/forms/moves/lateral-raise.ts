// ダンベルサイドレイズ: 肘を軽く曲げたまま、真横より少し前寄りの面で、肩の高さまで上げる
import { aside, dumbbells, mix, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';

const body = stand({ width: 0.28, out: 14, bend: 14, lean: 5, neck: -4 });

export const at: Motion = u => ({
  ...body, blades: { back: 4, up: -2 },
  arms: { upper: aside(mix(11, 85, u), mix(-10, 24, u)), bend: mix(16, 22, u), toward: [0, 0, 1], turn: mix(120, 90, u) },
  gear: dumbbells,
});
