// ワンハンドダンベルロウ: 右手と、右の膝からすねまでを台に置き、左の肘を、腰の方へ引き上げる。前腕はいつも真下へ垂れるので、手は「J」の字に上がる
import { bench, dumbbell } from '../gear.ts';
import { DEG } from '../math.ts';
import { aim, keys, mix, touchAt } from '../motion.ts';
import type { Motion } from '../motion.ts';
import type { Vec3 } from '../skeleton.ts';

const H = 0.4, flat = bench({ height: H, z: 0.42 }), hips: Vec3 = [0.1, 0.85, -0.12];
/**
 * 上腕を、真下から後ろへ deg 度まで引き上げる。肘は、前腕が真下を向くだけ曲げる（toward を少し内へ向けて、肘のもとからの外への開きを打ち消す）。
 * hang = よけいに曲げる分（握った重りは、前腕の線より後ろに来るので、肘の真下へ戻す）。turn を少し足すと、ダンベルの後ろの頭が外を向いて、立っている脚の太ももから離れる
 */
const pull = (deg: number, out: number, inward: number, turn: number, hang: number) => {
  const upper = aim(-deg, out);
  return { upper, bend: Math.acos(-upper[1]) / DEG + hang, toward: [-inward, -1, Math.cos(deg * DEG)] as Vec3, turn };
};
/** 支える手は、肩の真下。手のひらはクッションに 1cm 沈み、指は、丸めずに台の上へ伸ばす */
const support = { ...touchAt([-0.075, H - 0.002, 0.49], [0, -1, 0], [1, 0, 0.2], [-0.3, 0, -1]), r: 0.01, close: -0.2 };

export const at: Motion = u => ({
  hips, lean: 82, spine: -3, neck: -10,
  blades: { L: { back: keys(u, [[0, -8], [0.3, 5], [0.65, 15], [1, 18]]) }, R: {} },
  arms: { L: pull(mix(6, 93, u), keys(u, [[0, 4], [0.65, 18], [1, 22]]), keys(u, [[0, 0], [0.5, 0.22], [1, 0.15]]), keys(u, [[0, 92], [0.65, 98], [1, 100]]), keys(u, [[0, 0], [0.65, 1], [1, 3.5]])), R: support },
  // 立っている脚は、足をお尻より 18cm 後ろへ引く。近いと、引いた所で、ダンベルが太ももの前に当たって見える
  legs: { L: { sole: [0.325, 0, -0.3], out: 12 }, R: { thigh: aim(15), bend: 102, ankle: -56 } },
  gear: rig => [flat, dumbbell(rig.arm.L.grip, rig.arm.L.thumb)],
  touch: (['knee', 'shin', 'foot', 'hand'] as const).map(part => ({ part, gear: flat.name, side: 'R' as const })),
});
