// クランチ: 骨盤を後ろへ倒して腰を床に押し付けながら、背中を上から順に丸めて、肩甲骨が床から離れる所まで
import { mat } from '../gear.ts';
import { feet, lieOnFloor, mix, torso } from '../motion.ts';
import type { Motion } from '../motion.ts';

const flat = lieOnFloor({ neck: 4, spine: [12, 4, -4] }), legs = feet({ width: 0.3, z: 0.46, out: 10 }), floor = mat(-0.31);

export const at: Motion = u => {
  // 骨盤は 11度後ろへ倒れ、お尻が床の上を頭の方へ少しころがる（腰のすき間がなくなる）。丸めは、腰・背中の真ん中・上へ同じくらいずつ分ける（1か所に集めると、腹が折れて見える）
  const body = { lean: (flat.lean ?? 0) - 11 * u, hips: mix(flat.hips, [0, 0.118, -0.027], u), spine: mix([12, 4, -4], [28, 24, 12], u), neck: mix(4, 11, u) }, { at: on, dir } = torso(body);
  return {
    ...body, legs, gear: [floor], touch: [{ part: 'hips', gear: '床' }],
    // 手は、頭から見ていつも同じ所。指先を耳の後ろへ軽く添える。肘は体の真横へ開き、手首は前腕とまっすぐ（折ると、横から見て前腕がなく見える）
    arms: { grip: on([0.168, 1.635, -0.055], 'head'), thumb: dir([-0.35, -0.73, -0.58], 'head'), elbow: dir([0.8, 0.53, -0.3], 'head'), close: 0.25, r: 0 },
  };
};
