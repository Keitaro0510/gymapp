// ダンベルカール: 肘を体の横に置いたまま、巻き上げる。太ももの横は縦握りで通り、過ぎてから手のひらを上へ回す
import { aim, dumbbells, keys, mix, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';

const body = stand({ width: 0.28, out: 14, bend: 10, lean: 3 });

export const at: Motion = u => ({
  ...body, blades: { back: 8, up: -2 },
  // 手首は、少し甲の側へ。0 のままだと、指を巻いた手が、前腕より体の側へ巻きこんで見える
  arms: { upper: aim(mix(-2, 10, u), 11), bend: mix(9, 128, u), toward: [0, 0, 1], turn: keys(u, [[0, 90], [0.25, 88], [0.65, 6], [1, 0]]), wrist: 8 },
  gear: dumbbells,
});
