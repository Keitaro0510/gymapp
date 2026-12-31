// 器具を1つずつ並べて見るための中身（node tools/forms/sheet.mjs --gear）。
// 大きいものは立った体を、小さいものは 30cm の印を、大きさの目安に添える
import type { CameraSpot } from '../../src/forms/camera.ts';
import { viewAxes } from '../../src/forms/camera.ts';
import { abWheel, barbell, beam, bench, cable, cableBar, cableTower, closeGrip, dipBars, dumbbell, ezBar, footPlate, gear, grip, handle, latBar, latMachine, lever, mat, pad, placed, pullUpBar, rails, rod, roller, rope, smithBar, smithRack, stack, step } from '../../src/forms/gear.ts';
import type { Gear } from '../../src/forms/gear.ts';
import { add, addScaled, dot, scale, DEG } from '../../src/forms/math.ts';
import { armsDown, stand } from '../../src/forms/motion.ts';
import type { Motion, Scene } from '../../src/forms/motion.ts';
import type { Vec3 } from '../../src/forms/skeleton.ts';

interface Item { name: string; gear: readonly Gear[]; yaw?: number; pitch?: number; /** 目安の体を立たせる所（省くと、小さいもの = 30cm の印だけ） */ body?: readonly [number, number] }

const mark = (at: Vec3): Gear => gear('30cm', [rod([-0.15, 0, 0], [0.15, 0, 0], 0.0025, 'cable'), rod([-0.15, -0.015, 0], [-0.15, 0.015, 0], 0.0025, 'cable'), rod([0.15, -0.015, 0], [0.15, 0.015, 0], 0.0025, 'cable')], at);
const BESIDE = [0.75, 0] as const;
export const SHELF: readonly Item[] = [
  { name: 'バーベル', gear: [barbell([0, 0.225, 0.3])], body: [0, 0], yaw: 40 },
  { name: 'EZバー', gear: [ezBar([0, 1, 0]), mark([0, 0.8, 0])], yaw: 20 },
  { name: 'ダンベル', gear: [dumbbell([0, 1, 0]), mark([0, 0.88, 0])] },
  { name: 'ケーブルのバー', gear: [cableBar([0, 1, 0]), cable([0, 1.06, 0], [0, 1.3, 0]), mark([0, 0.9, 0])], yaw: 15 },
  { name: 'ラットのバー', gear: [latBar([0, 1, 0]), cable([0, 1.06, 0], [0, 1.4, 0]), mark([0, 0.85, 0])], yaw: 15 },
  { name: '狭い取っ手', gear: [closeGrip([0, 1, 0]), cable([0, 1, 0.16], [0, 1, 0.5]), mark([0, 0.86, 0])], yaw: 50 },
  { name: '片手の取っ手', gear: [handle([0, 1, 0], [1, 0, 0], [0, 1, 0]), cable([0, 1.13, 0], [0, 1.3, 0]), mark([0, 0.93, 0])] },
  { name: 'ロープ', gear: [rope([0, 1.2, 0], { L: [0.1, 0.98, 0.05], R: [-0.1, 0.98, 0.05] }), cable([0, 1.2, 0], [0, 1.5, 0]), mark([0, 0.8, 0])] },
  { name: 'ローラー', gear: [abWheel([0, 0.095, 0]), mark([0, 0.03, 0.2])] },
  { name: 'ベンチ（平ら）', gear: [bench()], body: BESIDE, yaw: 50 },
  { name: 'ベンチ（斜め30）', gear: [bench({ back: 30 })], body: BESIDE, yaw: 50 },
  { name: 'ベンチ（椅子80）', gear: [bench({ back: 80 })], body: BESIDE, yaw: 50 },
  { name: '台', gear: [step([0, 0.12, 0])], body: BESIDE },
  { name: 'マット', gear: [mat()], body: [0.7, -0.4] },
  { name: '丸いパッド', gear: [roller([0, 1, 0]), mark([0, 0.88, 0])] },
  { name: '平たいパッド', gear: [pad([0, 1, 0], [0, 0, 1]), mark([0, 0.78, 0])] },
  { name: '動く腕と握り', gear: [lever([[0, 1.4, 0], [0, 1.2, 0.2], [0, 0.9, 0.22]]), grip([0, 0.9, 0.22], [1, 0, 0]), mark([0, 0.78, 0.2])], yaw: 50 },
  { name: '足の板とレール', gear: [footPlate([0, 0.9, 0.9], [0, 0.707, -0.707], [0, 0.707, 0.707]), rails([0, 0.25, 0.25], [0, 1.25, 1.25])], body: BESIDE, yaw: 60 },
  { name: '柱と重りの束', gear: [beam([-0.3, 0, 0], [-0.3, 1.5, 0]), stack([0.1, 0, 0])], body: BESIDE },
  { name: 'ケーブルの柱', gear: [cableTower([0, 1.2, 0]), cable([0, 1.2, 0], [0, 1, -0.5])], body: [0.7, -0.2], yaw: 150 },
  { name: 'ラットプルダウンの台', gear: [latMachine({ seat: 0.5, thigh: { y: 0.66, z: 0.3 }, pulley: [0, 2.2, 0.25] })], body: [0.8, 0], yaw: 45 },
  { name: 'スミスの柱とバー', gear: [smithRack(0), smithBar([0, 1.1, 0])], body: [0, -0.35], yaw: 35 },
  { name: '懸垂の棒', gear: [pullUpBar()], body: [0, 0], yaw: 30 },
  { name: 'ディップの棒', gear: [dipBars()], body: [0, 0.55], yaw: 40 },
];

/** 目安に立つ体（xz に。離れた所に立たせると、写らない） */
const figure = ([x, z]: readonly [number, number]): Scene => {
  const s = stand({ width: 0.24, z }), foot = (side: number) => ({ sole: [x + side * 0.12, 0, z] as Vec3, out: 15 });
  return { ...s, hips: [x, s.hips[1], s.hips[2]], arms: armsDown(), legs: { L: foot(1), R: foot(-1) } };
};
/** 器具の全体（と、目安の体）が入る、カメラの場所 */
function fit(item: Item, yaw: number, pitch: number, aspect: number): CameraSpot {
  const points: { p: Vec3; r: number }[] = item.gear.flatMap(g => placed(g)).flatMap(p => (p.shape === 'rod' ? [{ p: p.from, r: p.r }, { p: p.to, r: p.r }] : [{ p: p.at, r: Math.hypot(...p.size) * 0.42 }]));
  if (item.body) points.push({ p: [item.body[0], 1.62, item.body[1]], r: 0.12 }, { p: [item.body[0], 0.1, item.body[1]], r: 0.2 });
  const { toCamera, right, up } = viewAxes(yaw, pitch);
  const range = (axis: Vec3): readonly [number, number] => [Math.min(...points.map(o => dot(o.p, axis) - o.r)), Math.max(...points.map(o => dot(o.p, axis) + o.r))];
  const x = range(right), y = range(up), z = range(toCamera), t = Math.tan(10 * DEG), mid = (a: readonly [number, number]): number => (a[0] + a[1]) / 2;
  return { yaw, pitch, target: add(addScaled(scale(right, mid(x)), up, mid(y)), scale(toCamera, mid(z))), distance: Math.max((y[1] - y[0]) / 2 / t, (x[1] - x[0]) / 2 / (t * aspect)) * 1.12 + (z[1] - z[0]) * 0.35 };
}

export interface GearCell { motion: Motion; u: number; yaw: number; pitch: number; zoom: number; title: string; levels: Record<string, number>; spot?: CameraSpot }
/** 並べる中身。ids があれば、その名前のものだけ */
export function gearCells(o: { ids: readonly string[]; w: number; h: number; columns?: number }): { cells: GearCell[]; columns: number } {
  const items = SHELF.filter(i => !o.ids.length || o.ids.some(id => i.name.includes(id)));
  return {
    columns: o.columns ?? 6,
    cells: items.map(i => {
      const yaw = i.yaw ?? 30, pitch = i.pitch ?? 14, scene: Scene = { ...figure(i.body ?? [60, 0]), gear: i.gear };
      return { motion: () => scene, u: 0, yaw, pitch, zoom: 1, title: i.name, levels: {}, spot: fit(i, yaw, pitch, o.w / o.h) };
    }),
  };
}
