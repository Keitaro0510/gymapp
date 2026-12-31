// 器具を見るための中身（node tools/forms/sheet.mjs --gear）。
// 棚（SHELF）: 器具を1つずつ。大きいものは立った体を、小さいものは 30cm の印を、大きさの目安に添える
// 仮の姿勢（FITS。--gear=fit）: 体が器具に正しく触れているかを見る、始めと終わりの形。種目を書くときの出発点にする（細かいフォームは、種目ごとに詰める）
import type { CameraSpot } from '../../src/forms/camera.ts';
import { viewAxes } from '../../src/forms/camera.ts';
import { BAR_PAD_R, abWheel, barbell, beam, bench, cable, cableBar, cableTower, calfBlock, closeGrip, crossBench, dipBars, dumbbell, ezBar, footPlate, gear, grip, handle, latBar, latMachine, lever, mat, pad, placed, pullUpBar, rails, rod, roller, rope, smithBar, smithRack, stack, step, weight } from '../../src/forms/gear.ts';
import type { Gear } from '../../src/forms/gear.ts';
import { chestPress, cableStation, lateralRaise, legCurl, legExtension, legPress, pecDeck, rowSeat } from '../../src/forms/machines.ts';
import { add, addScaled, dist, dot, lerp, norm, scale, sub, DEG } from '../../src/forms/math.ts';
import { aim, armsDown, dumbbells, feet, find, glow, hold, mix, pinTorso, reachTo, shouldersAt, sitOn, stand, torso, touchAt, SPOT } from '../../src/forms/motion.ts';
import type { Motion, Scene } from '../../src/forms/motion.ts';
import { armOf, legOf, SIZE } from '../../src/forms/rig.ts';
import type { ArmReach, LegPlant, TorsoSpec } from '../../src/forms/rig.ts';
import type { Vec3 } from '../../src/forms/skeleton.ts';
import { DEFAULT_PARTS } from '../../src/muscles.ts';

interface Item { name: string; gear: readonly Gear[]; yaw?: number; pitch?: number; /** 目安の体を立たせる所（省くと、小さいもの = 30cm の印だけ） */ body?: readonly [number, number] }

const mark = (at: Vec3): Gear => gear('30cm', [rod([-0.15, 0, 0], [0.15, 0, 0], 0.0025, 'cable'), rod([-0.15, -0.015, 0], [-0.15, 0.015, 0], 0.0025, 'cable'), rod([0.15, -0.015, 0], [0.15, 0.015, 0], 0.0025, 'cable')], at);
const BESIDE = [-0.85, -0.25] as const;
export const SHELF: readonly Item[] = [
  { name: 'バーベル', gear: [barbell([0, 0.225, 0.3])], body: [0, 0], yaw: 40 },
  { name: 'EZバー', gear: [ezBar([0, 1, 0]), mark([0, 0.8, 0])], yaw: 20 },
  { name: 'ダンベル', gear: [dumbbell([0, 1, 0]), mark([0, 0.88, 0])] },
  { name: 'ケーブルのバー', gear: [cableBar([0, 1, 0]), cable([0, 1.06, 0], [0, 1.3, 0]), mark([0, 0.9, 0])], yaw: 15 },
  { name: 'ラットのバー', gear: [latBar([0, 1, 0]), cable([0, 1.06, 0], [0, 1.4, 0]), mark([0, 0.85, 0])], yaw: 15 },
  { name: '狭い取っ手', gear: [closeGrip([0, 1, 0]), cable([0, 1, 0.16], [0, 1, 0.5]), mark([0, 0.86, 0])], yaw: 50 },
  { name: '片手の取っ手', gear: [handle([0, 1, 0], [1, 0, 0], [0, 1, 0]), cable([0, 1.13, 0], [0, 1.3, 0]), mark([0, 0.93, 0])] },
  { name: 'ロープ', gear: [rope([0, 1.2, 0], { L: { grip: [0.1, 0.96, 0.05], thumb: [0.2, -1, 0.2] }, R: { grip: [-0.1, 0.96, 0.05], thumb: [-0.2, -1, 0.2] } }), cable([0, 1.2, 0], [0, 1.5, 0]), mark([0, 0.8, 0])] },
  { name: 'ローラー', gear: [abWheel([0, 0.095, 0]), mark([0, 0.03, 0.2])] },
  { name: 'ベンチ（平ら）', gear: [bench({ z: 0.3 })], body: BESIDE, yaw: 50 },
  { name: 'ベンチ（斜め30）', gear: [bench({ back: 30 })], body: BESIDE, yaw: 50 },
  { name: 'ベンチ（椅子80）', gear: [bench({ back: 80 })], body: BESIDE, yaw: 50 },
  { name: '台', gear: [step([0, 0.12, 0])], body: BESIDE },
  { name: 'カーフレイズの台', gear: [calfBlock()], body: [-0.95, 0.1], yaw: 30 },
  { name: 'マット', gear: [mat()], body: [0.7, -0.4] },
  { name: '丸いパッド', gear: [roller([0, 1, 0]), mark([0, 0.88, 0])] },
  { name: '平たいパッド', gear: [pad([0, 1, 0], [0, 0, 1]), mark([0, 0.78, 0])] },
  { name: '動く腕と握り', gear: [lever([[0, 1.4, 0], [0, 1.2, 0.2], [0, 0.9, 0.22]]), grip([0, 0.9, 0.22], [1, 0, 0]), mark([0, 0.78, 0.2])], yaw: 50 },
  { name: '足の板とレール', gear: [footPlate([0, 0.85, 0.75], [0, -0.707, -0.707], [0, 0.707, -0.707]), rails([0, 0.15, 0.25], [0, 1.15, 1.25])], body: [-0.75, 0.6], yaw: 140 },
  { name: '柱と重りの束', gear: [beam([-0.3, 0, 0], [-0.3, 1.5, 0]), stack([0.1, 0, 0])], body: BESIDE },
  { name: 'ケーブルの柱', gear: [cableTower([0, 1.2, 0]), cable([0, 1.2, 0], [0, 1, -0.5])], body: [0.7, -0.2], yaw: 150 },
  { name: 'ラットプルダウンの台', gear: [latMachine({ seat: 0.42, thigh: { y: 0.59, z: 0.25 }, pulley: [0, 2.1, 0.2] }), weight([0, 0, 0.84], 0.2), latBar([0, 1.8, 0.2]), cable([0, 1.86, 0.2], [0, 2.1, 0.2])], body: [0.95, 0.1], yaw: 40 },
  { name: 'スミスの柱とバー', gear: [smithRack(0), smithBar([0, 1.1, 0])], body: [0, -0.35], yaw: 35 },
  { name: '懸垂の棒', gear: [pullUpBar()], body: [0, 0], yaw: 30 },
  { name: 'ディップの棒', gear: [dipBars()], body: [0, 0.55], yaw: 40 },
];

// ---------- 仮の姿勢 ----------

/** 前から水平に引く、狭い取っ手のケーブル（立って・座って）。引ききった握りは、拳が腹に触れる手前で、バーを腹に当てる所より up だけ高い */
function cableRow(body: TorsoSpec & Pick<Scene, 'legs'>, pulley: Vec3, up: number, still: readonly Gear[] = [], touch: Scene['touch'] = []): Motion {
  const near = add(torso(body).at(SPOT.barOnBelly, 'spine2'), [0, up, 0.035]), grips = (at: Vec3): ArmReach => hold(at, { width: 0.13, style: 'neutral', elbow: [0.6, -0.9, -0.5] });
  const far = reachTo(body, near, sub(pulley, near), grips, 10), pull = (at: Vec3): Vec3 => norm(sub(pulley, at)), tie = (at: Vec3): Vec3 => addScaled(at, pull(at), 0.165), station = cableStation(pulley, tie(far));
  return u => { const at = mix(far, near, u); return { ...body, arms: grips(at), touch, gear: [...still, closeGrip(at, pull(at)), ...station(tie(at))] }; };
}
/** スミスマシンのプレス。low = バーを下ろす所（休めの姿勢での、体の点）、width = 手の幅 */
function smithPress(back: number, low: Vec3, elbow: Vec3, width: number): Motion {
  const seat = bench({ back }), body = sitOn(seat, { neck: back > 60 ? 0 : 6 }), down = torso(body).at(low), grips = (at: Vec3): ArmReach => hold(at, { width, elbow, wrist: 12 }), up = reachTo(body, down, [0, 1, 0], grips, 10), rack = smithRack(down[2]);
  return u => { const at = mix(up, down, u); return { ...body, legs: feet({ width: 0.5, z: 0.43, out: 18 }), arms: grips(at), touch: [{ part: 'hips', gear: seat.name }, { part: 'back', gear: seat.name }], gear: [seat, rack, smithBar(at)] }; };
}
function hipThrust(): Motion {
  const seat = crossBench({ height: 0.4 }), body = (u: number): TorsoSpec => pinTorso({ lean: mix(-54, -88, u), spine: mix(8, 0, u), neck: mix(34, 14, u) }, SPOT.bladeTips, add(seat.edge, [0, -0.006, mix(0.004, -0.03, u)]));
  const z = find(0.7, 1.3, s => 88 - legOf(body(1), feet({ z: s, width: 0.36 })).bend), hips = (u: number): Vec3 => add(SPOT.barOnHips, [0, mix(0.05, 0, u), BAR_PAD_R - 0.014 + mix(0.022, 0, u)]); // お尻を下ろすと、バーは太ももに押されて、少し腹の方へ来る
  return u => { const t = body(u), bar = torso(t).at(hips(u), 'pelvis'); return { ...t, legs: feet({ z, width: 0.36, out: 15 }), arms: hold(bar, { width: 0.66, elbow: [1, -0.3, -0.7] }), touch: [{ part: 'back', gear: seat.name }, { part: 'hips', gear: 'バーベル' }], gear: [seat, barbell(bar, { pad: true })] }; };
}
function facePull(): Motion {
  // ロープは、親指を上にして握り、親指が後ろを向くまで引く。手は耳の横へ
  const pulley: Vec3 = [0, 1.65, 1.2], body = stand({ width: 0.34, bend: 14, lean: -4 }), blades = (u: number) => ({ back: mix(-6, 14, u) });
  const arms = (h: Vec3, u: number): ArmReach => ({ grip: h, thumb: mix([0, 1, 0.1], [0.1, 0.35, -1], u), elbow: mix([1, -0.7, -0.2], [1, -0.3, -0.5], u) });
  const far = reachTo(body, [0.07, 1.46, 0.2], [0, 0.12, 1], h => arms(h, 0), 10, blades(0)), knot = (h: Vec3): Vec3 => { const m: Vec3 = [0, h[1], h[2]]; return addScaled(m, norm(sub(pulley, m)), Math.sqrt(0.36 ** 2 - h[0] ** 2)); }, station = cableStation(pulley, knot(far));
  return u => { const h = mix(far, [0.27, 1.62, 0.06], u), k = knot(h); return { ...body, blades: blades(u), arms: arms(h, u), gear: rig => [rope(k, rig.arm), ...station(k)] }; };
}
function pressdown(): Motion {
  const body = stand({ width: 0.3, bend: 14, lean: 10, neck: -4 }), { elbow } = armOf(body, { upper: aim(2, 4), bend: 0, toward: [0, 0, 1], turn: 90 }), pulley: Vec3 = [0, 2.08, elbow[2] + 0.42];
  const bar = (u: number): Vec3 => addScaled([0, elbow[1], elbow[2]], aim(mix(108, 6, u)), SIZE.foreArm + 0.075), tie = (at: Vec3): Vec3 => add(at, [0, 0.05, 0]), station = cableStation(pulley, tie(bar(0)));
  return u => { const at = bar(u); return { ...body, arms: hold(at, { width: 0.4, elbow: [0.1, -1, -0.5], wrist: -4 }), gear: [cableBar(at), ...station(tie(at))] }; };
}
function calfRaise(): Motion {
  const block = calfBlock(), ball = 0.05;
  return u => { const t = stand({ y: 0.12, z: -0.02, bend: 5, heel: mix(-14, 40, u), hips: ball - 0.02, width: 0.24, out: 8 }); return { ...t, arms: hold(block.rail, { width: 0.42, elbow: [0.4, -1, -0.4], wrist: 10 }), touch: [{ part: 'foot', gear: block.name }], gear: [block] }; };
}
function bulgarian(): Motion {
  // 後ろ足は、甲を下にして台に乗せる。つま先を 30度 下げると、足首に無理がない
  const rear = crossBench({ z: -0.7 }), foot: LegPlant = { sole: [-0.11, rear.edge[1] + 0.069, rear.edge[2] - 0.04], up: [0, -0.87, 0.5], toe: [0, -0.5, -0.87], out: 0, knee: [0, -0.7, 1] };
  return u => ({
    hips: [0, mix(0.86, 0.53, u), mix(0.02, -0.06, u)], lean: mix(8, 24, u), neck: -6, legs: { L: { sole: [0.1, 0, 0.16], out: 6 }, R: foot }, arms: armsDown({ out: 9, bend: 8 }),
    touch: [{ part: 'foot', gear: rear.name, side: 'R' }], gear: rig => [rear, ...dumbbells(rig)],
  });
}
function dumbbellRow(): Motion {
  // 右の膝と手をベンチにつく。お尻を引いて、右の太ももを 28度 傾けると、左足が床に届く
  const flat = bench({ z: 0.38 }), top = flat.seat.point[1], knee: Vec3 = [-0.03, top + 0.058, -0.32], thigh = aim(28), hips = addScaled(add(knee, [SIZE.hip, 0, 0]), thigh, -SIZE.thigh);
  return u => ({
    hips, lean: 79, neck: -14, legs: { L: { sole: [0.3, 0, -0.52], out: 12 }, R: { thigh, bend: 122, toward: [0, 0, -1], ankle: -50 } },
    // 引く手は、肩の真下からお尻の方へ上がり、前腕はいつも真下へ垂れる。これ以上後ろへ引くと、ダンベルが立っている脚の太ももに当たる
    arms: { L: { grip: mix([0.24, 0.37, -0.02], [0.26, 0.68, -0.24], u), thumb: [0, 0, 1], elbow: [0.2, 1, -0.6] }, R: touchAt([-0.09, top + 0.02, 0.02], [0, -1, 0], [1, 0, 0.2], [-1, 0, -0.4]) },
    touch: [{ part: 'hand', gear: flat.name, side: 'R' }, { part: 'knee', gear: flat.name, side: 'R' }], gear: rig => [flat, dumbbell(rig.arm.L.grip, rig.arm.L.thumb)],
  });
}
/** 腕がほぼ伸びる所に、肩を置く。手から見て、下（up = −1。ぶら下がる）か上（up = 1。体を支える） */
function atArms(at: Vec3, arms: ArmReach, up: 1 | -1, shape: Omit<TorsoSpec, 'hips'>, z = 0): TorsoSpec {
  const body = (d: number): TorsoSpec => shouldersAt(add(at, [0, up * d, z]), shape);
  return body(find(0.3, 0.8, d => { const { state } = armOf(body(d), arms); return state.miss > 0 ? 1 : 8 - state.bend; }));
}
function pullUp(): Motion {
  const bar: Vec3 = [0, 2.3, 0], frame = pullUpBar(), arms = hold(bar, { width: 0.62, elbow: [0.7, -1, 0] }), low = atArms(bar, arms, -1, { lean: -2 }, -0.03), up = shouldersAt([0, 2.155, -0.18], { lean: -8, spine: -10 });
  return u => ({ ...up, lean: mix(-2, -8, u), spine: mix(0, -10, u), neck: mix(-6, -8, u), hips: mix(low.hips, up.hips, u), arms, legs: { thigh: aim(4), bend: 75 }, gear: [frame] });
}
function legRaise(): Motion {
  const bar: Vec3 = [0, 2.3, 0], frame = pullUpBar(), arms = hold(bar, { width: 0.5, elbow: [0.7, -1, 0] }), body = atArms(bar, arms, -1, { lean: -2 }, -0.03);
  return u => ({ ...body, neck: mix(0, 8, u), arms, legs: { thigh: aim(mix(4, 96, u)), bend: mix(10, 38, u) }, gear: [frame] });
}
function dips(): Motion {
  const height = 1.3, width = 0.56, bars = dipBars(height, width), arms: ArmReach = { grip: [width / 2, height, 0], thumb: [0, 0, 1], elbow: [0.35, 0, -1], r: 0.018, wrist: 12 };
  const top = atArms([0, height, 0], arms, 1, { lean: 10 }, 0.03), low = shouldersAt([0, height + 0.36, 0.2], { lean: 37 });
  return u => ({ lean: mix(10, 37, u), neck: mix(-4, -18, u), hips: mix(top.hips, low.hips, u), arms, legs: { thigh: aim(mix(2, 8, u)), bend: 70 }, gear: [bars] });
}
const ROW = rowSeat();
/** 名前は、部位の表（DEFAULT_PARTS）の種目名と同じ */
export const FITS: Readonly<Record<string, Motion>> = {
  レッグプレス: legPress().at, レッグエクステンション: legExtension().at, レッグカール: legCurl().at,
  チェストプレス: chestPress().at, ペックデックフライ: pecDeck().at, マシンラテラルレイズ: lateralRaise().at,
  シーテッドロウ: cableRow({ ...ROW.body, legs: ROW.legs }, ROW.pulley, 0.08, ROW.gear, [{ part: 'hips', gear: 'シート' }, { part: 'foot', gear: '足の板' }]),
  スタンディングケーブルロウ: cableRow(stand({ width: 0.3, bend: 22, lean: 3 }), [0, 1.15, 1.15], 0),
  フェイスプル: facePull(), トライセプスプレスダウン: pressdown(),
  スミスインクラインプレス: smithPress(30, lerp(SPOT.barOnCollar, SPOT.barOnChest, 0.3), [0.6, -1, 0], 0.66), スミスショルダープレス: smithPress(80, [0, 1.5, 0.155], [0.6, -1, 0.5], 0.62),
  ヒップスラスト: hipThrust(), カーフレイズ: calfRaise(), ブルガリアンスクワット: bulgarian(), ワンハンドダンベルロウ: dumbbellRow(),
  懸垂: pullUp(), レッグレイズ: legRaise(), チェストディップ: dips(),
};

// ---------- 並べる ----------

/** 目安に立つ体（[左右, 前後]）。省くと、写らないように、ずっと下に置く */
const figure = (at?: readonly [number, number]): Scene => {
  const [x, z] = at ?? [0, 0], y = at ? 0 : -60, s = stand({ width: 0.24, z, y }), foot = (side: number) => ({ sole: [x + side * 0.12, y, z] as Vec3, out: 15 });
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
export function gearCells(o: { ids: readonly string[]; gear?: boolean | string; us: readonly number[]; views: readonly { yaw: number; pitch: number; label: string }[]; zoom: number; w: number; h: number; columns?: number }): { cells: GearCell[]; columns: number } {
  const wanted = (name: string): boolean => !o.ids.length || o.ids.some(id => name.includes(id));
  if (o.gear === 'fit') return {
    columns: o.columns ?? o.views.length * o.us.length,
    cells: Object.entries(FITS).filter(([name]) => wanted(name)).flatMap(([name, motion]) => {
      const { primary, secondary = [] } = DEFAULT_PARTS[name] ?? {}, levels = primary ? glow({ primary, secondary }, 1) : {};
      return o.views.flatMap(v => o.us.map(u => ({ motion, u, yaw: v.yaw, pitch: v.pitch, zoom: o.zoom, title: `${name}  ${u === 0 ? '始め' : u === 1 ? '終わり' : `u=${u}`}`, levels })));
    }),
  };
  const items = SHELF.filter(i => wanted(i.name));
  return {
    columns: o.columns ?? 6,
    cells: items.map(i => {
      const yaw = i.yaw ?? 30, pitch = i.pitch ?? 14, scene: Scene = { ...figure(i.body), gear: i.gear };
      return { motion: () => scene, u: 0, yaw, pitch, zoom: 1, title: i.name, levels: {}, spot: fit(i, yaw, pitch, o.w / o.h) };
    }),
  };
}
