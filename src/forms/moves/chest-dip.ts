// チェストディップ: 腕で体を支えた所から、胴を前へ倒しながら、上腕が床と平行になるまで下りる
import { dipBars } from '../gear.ts';
import { SPOT, aim, fromHands, keys, mix, shouldersAt, torso } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { ArmReach } from '../rig.ts';
import type { Vec3 } from '../skeleton.ts';

const H = 1.3, bars = dipBars(H, 0.54);
const shape = (u: number) => ({ lean: mix(13, 37, u), spine: 0, neck: mix(-8, -18, u) }), blades = (u: number) => ({ up: mix(-4, 0, u), back: mix(0, 10, u) });
/** 下りる途中は、肘が手より後ろへ行く。手も棒の上で少し後ろへ傾けて、手首が小指の側へ折れすぎないようにする */
const arms = (u: number): ArmReach => ({ grip: [0.27, H, 0], thumb: [0, keys(u, [[0, 0], [0.5, 0.14], [1, 0.1]]), 1], elbow: [0.72, 0, -1], wrist: 15, r: 0.018 });
const top = torso(fromHands(arms(0), [0, 1, 0.08], shape(0), 9, blades(0))).at(SPOT.shoulders);
/** 肩の通り道: 先に前へ出て、ゆるい弧で下りる（前腕が立ったままになる） */
const shoulders = (u: number): Vec3 => [0, mix(top[1], H + 0.34, u), keys(u, [[0, top[2]], [0.5, 0.15], [1, 0.2]])];

export const at: Motion = u => ({
  ...shouldersAt(shoulders(u), shape(u)), blades: blades(u), arms: arms(u), gear: [bars],
  // 胴を前へ倒すにつれて、太ももは後ろへ流す（真下に下げたままだと、バーの所で体が急に折れて見える）
  legs: { thigh: aim(mix(-4, -22, u)), bend: 70, ankle: -30 },
});
