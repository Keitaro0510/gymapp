// クランチ: 骨盤を後ろへ倒して腰を床に押し付けながら、背中を上から順に丸めて、肩甲骨が床から離れる所まで
import { mat } from '../gear.ts';
import { feet, lieOnFloor, mix, torso } from '../motion.ts';
import type { Motion } from '../motion.ts';

const flat = lieOnFloor({ neck: 4, spine: [12, 4, -4] }), legs = feet({ width: 0.3, z: 0.46, out: 10 }), floor = mat(-0.31);

export const at: Motion = u => {
  // 骨盤は 11度後ろへ倒れ、お尻が床の上を頭の方へ少しころがる（腰のすき間がなくなる）。丸めは、腰・背中の真ん中・上へ同じくらいずつ分ける（1か所に集めると、腹が折れて見える）
  const body = { lean: (flat.lean ?? 0) - 11 * u, hips: mix(flat.hips, [0, 0.118, -0.027], u), spine: mix([12, 4, -4], [28, 24, 12], u), neck: mix(4, 20, u) }, { at: on, dir } = torso(body);
  return {
    ...body, legs, gear: [floor], touch: [{ part: 'hips', gear: '床' }],
    // 手は、頭から見ていつも同じ所。手のひらと指を、耳の後ろから頭の後ろへ軽く添える（palm で向きも決めておくと、上げきっても離れない）
    arms: { grip: on([0.09, 1.645, -0.065], 'head'), palm: dir([-0.77, -0.18, 0.62], 'head'), thumb: dir([0.05, -0.98, -0.23], 'head'), elbow: dir([1, 0.1, 0.18], 'head'), close: 0.05, r: 0 },
  };
};
