// 骨組みを確かめる、簡単な姿勢（体の曲がり方を見るのにも使う）。node tools/forms/sheet.mjs --poses
import type { Scene } from '../../src/forms/motion.ts';
import { aim, armsDown, feet, hold, lieOn, stand, dumbbells } from '../../src/forms/motion.ts';
import { barbell, bench } from '../../src/forms/gear.ts';
import type { Arm } from '../../src/forms/rig.ts';
import { REST_AXES, REST_LEFT } from '../../src/forms/skeleton.ts';
import type { Vec3 } from '../../src/forms/skeleton.ts';
import { sub } from '../../src/forms/math.ts';

const up = stand({ width: 0.24 });
const arm = (upper: Vec3, bend: number, toward: Vec3, turn: number, close = 0): (() => Scene) => () => ({ ...up, arms: { upper, bend, toward, turn, close } });
const flat = bench();
const rest: Arm = { upper: sub(REST_LEFT.fore, REST_LEFT.arm), bend: 13.6, toward: [0, 0, 1], turn: 0, close: 0 };
export const POSES: Record<string, () => Scene> = {
  '休め': () => ({ ...up, arms: rest }),
  '腕を真上': arm([0.12, 1, 0.02], 8, [0, 0, 1], 90),
  '腕を真横（手のひら下）': arm([1, 0, 0.05], 8, [0, 0, 1], 90),
  '腕を前（手のひら下）': arm([0.08, 0, 1], 8, [0, 1, 0], 170),
  '肘90・手のひら上': arm([0.1, -1, 0], 90, [0, 0, 1], 0),
  '肘90・縦': arm([0.1, -1, 0], 90, [0, 0, 1], 90),
  '肘90・手のひら下': arm([0.1, -1, 0], 90, [0, 0, 1], 175),
  '握る（ダンベル）': () => ({ ...up, arms: armsDown({ out: 12 }), gear: dumbbells }),
  '寝て腕を上へ': () => { const t = lieOn(flat, { neck: -4 }); return { ...t, legs: feet({ width: 0.56, z: 0.38, out: 25 }), arms: hold([0, t.hips[1] + 0.6, t.hips[2] - 0.47], { width: 0.72, elbow: [1, -0.4, 0.4], wrist: 15 }), gear: [flat, barbell([0, t.hips[1] + 0.6, t.hips[2] - 0.47])] }; },
  '深くしゃがむ': () => ({ ...stand({ width: 0.4, out: 28, bend: 120, lean: 38 }), arms: { upper: aim(80, 8), bend: 10, toward: [0, 1, 0], turn: 90, close: 0 } }),
  '前に倒れる': () => ({ ...stand({ width: 0.26, bend: 20, lean: 80 }), arms: { upper: [0.02, -1, 0], bend: 8, toward: [0, 0, 1], turn: 175, close: 0 } }),
};
void REST_AXES;
