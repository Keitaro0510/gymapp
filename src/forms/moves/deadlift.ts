// デッドリフト: 床のバーを、すねと太もものすぐ前をまっすぐ上げる。バーが膝に来るまでは胴の角度を保ち、過ぎたら胴が起きる
import { barbell, PLATE_R } from '../gear.ts';
import { feet, fromHands, hold, keys, mix } from '../motion.ts';
import type { Motion } from '../motion.ts';

export const at: Motion = u => {
  const y = keys(u, [[0, PLATE_R], [0.2, 0.325], [0.4, 0.435], [0.6, 0.58], [0.8, 0.71], [0.92, 0.77], [1, 0.8]]);
  const arms = hold([0, y, 0.035], { width: 0.52, elbow: [0.5, 0, -1] }), blades = { up: -3, back: mix(2, 8, u) };
  // 腕は伸ばしたまま。肩を、バーの真上より少し前に置き、上で後ろへ引く。膝の角度は、足とお尻の位置から決まる
  const ahead = keys(u, [[0, 0.11], [0.2, 0.07], [0.4, 0.08], [0.6, 0.15], [0.8, 0.12], [0.92, 0], [1, -0.19]]);
  const lean = keys(u, [[0, 63], [0.2, 62.5], [0.4, 61], [0.5, 56.5], [0.6, 49], [0.8, 31], [0.92, 16], [1, 2]]);
  const body = fromHands(arms, [0, 1, ahead], { lean, spine: -3, neck: mix(-14, 0, u) }, 8, blades);
  return { ...body, blades, legs: feet({ width: 0.3, out: 14 }), arms, gear: [barbell([0, y, arms.grip[2]])] };
};
