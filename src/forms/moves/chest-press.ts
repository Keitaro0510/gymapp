// チェストプレス: 背中を背もたれに付けたまま、胸の真ん中の高さの握りを、前へ押す
import { chestPress } from '../machines.ts';
import { keys, mix } from '../motion.ts';
import type { Motion } from '../motion.ts';

const M = chestPress({ from: 126, to: 24, width: 0.58 });

export const at: Motion = u => {
  const press = M.at(u);
  return {
    ...press, blades: { back: mix(14, 5, u), up: -3 },
    arms: {
      ...press.arms,
      // 上から見て、前腕は、始めは内へ、押しきると前へ向く。手も握りに少し斜めに当てて、手首が横へ折れないようにする
      thumb: [-1, 0, keys(u, [[0, -0.2], [0.5, -0.24], [1, 0.02]])],
      // 横から見て、前腕がいつも押す向き（床と平行）にそろう肘の高さ。肘は、手と同じ高さで、肩の高さまでは上げない
      elbow: [1, keys(u, [[0, -0.66], [0.5, -0.34], [1, -0.73]]), -0.8],
    },
  };
};
