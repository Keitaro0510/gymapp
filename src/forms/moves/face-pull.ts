// フェイスプル: ロープの両端を、耳の横へ引く。肘を肩の高さで先に真横へ開き、途中から前腕を起こして、親指を後ろへ向ける
import { rope } from '../gear.ts';
import { cableStation } from '../machines.ts';
import { addScaled, norm, sub } from '../math.ts';
import { keys, mix, reachTo, stand } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { ArmReach } from '../rig.ts';
import type { Vec3 } from '../skeleton.ts';

const PULLEY: Vec3 = [0, 1.65, 1.16], STRAND = 0.36; // 滑車（目の高さ）と、ロープの結び目から握りまでの長さ
const pose = (u: number) => stand({ width: 0.3, out: 13, bend: 9, lean: mix(-1, -4.5, u), spine: mix(-3, -4, u), hips: 0.004 }), blades = (u: number) => ({ back: mix(-8, 20, u) });
const arms = (hand: Vec3, u: number): ArmReach => ({
  grip: hand, thumb: keys(u, [[0, [0, 1, -0.35]], [0.6, [0.05, 0.9, -0.75]], [1, [0.1, 0.7, -1]]] as [number, Vec3][]),
  elbow: keys(u, [[0, [0.8, -0.6, 0]], [0.3, [1, -0.3, 0]], [0.6, [1, -0.15, -0.1]], [1, [1, 0.1, -0.25]]] as [number, Vec3][]),
});
const far = reachTo(pose(0), [0.05, 1.45, 0.2], [0, 0.08, 1], hand => arms(hand, 0), 9, blades(0));
/** 両手の真ん中から、滑車の方へ。両手が開くほど、近づく */
const knotOf = ([x, y, z]: Vec3): Vec3 => addScaled([0, y, z], norm(sub(PULLEY, [0, y, z])), Math.sqrt(STRAND ** 2 - x ** 2)), station = cableStation(PULLEY, knotOf(far));

export const at: Motion = u => {
  const hand = mix(far, [0.265, 1.66, -0.015], u), knot = knotOf(hand);
  return { ...pose(u), blades: blades(u), arms: arms(hand, u), gear: rig => [rope(knot, rig.arm), ...station(knot)] };
};
