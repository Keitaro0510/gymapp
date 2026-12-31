// ダンベルカール: 肘を体の横に置いたまま、巻き上げる。太ももの横は縦握りで通り、過ぎてから手のひらを上へ回す
import { aim, dumbbells, keys, mix, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';

const body = stand({ width: 0.28, out: 14, bend: 10, lean: 3 });

export const at: Motion = u => ({
  ...body, blades: { back: 8, up: -2 },
  arms: { upper: aim(mix(-2, 10, u), 10), bend: mix(9, 136, u), toward: [0, 0, 1], turn: keys(u, [[0, 90], [0.25, 88], [0.65, 6], [1, 0]]) },
  gear: dumbbells,
});
