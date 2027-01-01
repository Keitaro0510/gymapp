// ハンマーカール: 手のひらを向かい合わせたまま（親指が上）、肘を体の横に置いて巻き上げる
import { aim, dumbbells, mix, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';

const body = stand({ width: 0.28, out: 14, bend: 7, lean: 2 });

export const at: Motion = u => ({
  ...body, blades: { back: 8, up: -2 },
  arms: { upper: aim(mix(-2, 9, u), 11.5), bend: mix(8, 123, u), toward: [0, 0, 1], turn: 92 },
  gear: dumbbells,
});
