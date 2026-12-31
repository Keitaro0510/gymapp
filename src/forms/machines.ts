// マシンを、体にぴったり合う寸法で組み立てる（three を読まない）。
// 関節の角度の範囲（from → to）から、体・手足・器具のそろった動き at(t) を作る（t = 0 が from、1 が to）。
//   export const { at } = legExtension();
//   const M = chestPress({ to: 20 }); export const at: Motion = u => ({ ...M.at(u), blades: { back: 10 } });   // 変えたい所だけ上書き
// 回る軸やパッドの位置は、体の関節の位置から計算する
import type { Vec3 } from './skeleton.ts';
import { GHOST, PLATE_R, bench, cable, cableTower, footPlate, gear, grip, joined, lever, mirrored, mirrorParts, pad, rod, stack, strut, turned, weight } from './gear.ts';
import type { Bench, Gear, Surface } from './gear.ts';
import { add, addScaled, cross, dist, dot, flip, norm, qAxis, qRot, scale, sub, DEG } from './math.ts';
import { aim, aside, feet, find, mix, sitAt, sitOn, torso, SPOT } from './motion.ts';
import type { Motion, Touch } from './motion.ts';
import { armOf, legOf, shoulderOf, SIZE } from './rig.ts';
import type { ArmReach, ArmSwing, LegPlant, TorsoSpec } from './rig.ts';

export interface Machine {
  /** 体・手足・器具・触れる所のそろった動き */
  at: Motion;
  /** 座る所。座り方を変えるときは、sitOn(chair, { … }) */
  chair: Bench;
}
/** 動かす関節の角度（度） */
export interface Range { from?: number; to?: number }

const X: Vec3 = [1, 0, 0], Y: Vec3 = [0, 1, 0];
const SEAT = 'シート', PRESS = 0.006; // PRESS = パッドが、皮ふを押す深さ
const SEATED: readonly Touch[] = [{ part: 'back', gear: SEAT }, { part: 'hips', gear: SEAT }];
/** 骨の線から皮ふまでの厚み（休めの姿勢の体を輪切りにして測った値）。すねは足首のすぐ上、太ももは膝の少し上、腕は肘 */
const SKIN = { shinFront: 0.019, shinBack: 0.061, thighFront: 0.087, thighBack: 0.066, elbowOut: 0.053 };
/** 横から見て、伸ばした脚の向き d の、お皿の側 */
const above = (d: Vec3): Vec3 => norm([0, d[2], -d[1]]);
/** 座面の前の端の近くで、太ももの裏がちょうど座面に触れる、太ももの向き */
function thighOn({ seat }: { seat: Surface }, body: TorsoSpec): Vec3 {
  const under = (d: Vec3): Vec3 => addScaled(addScaled([0, body.hips[1], body.hips[2]], d, SIZE.thigh * 0.62), above(d), -SKIN.thighBack);
  return aim(find(60, 125, deg => dot(sub(under(aim(deg)), seat.point), seat.normal) + PRESS));
}

// ---------- 枠 ----------

/** 椅子を支える枠。rear = 後ろの端（重りの束の前）、half = 前の床の棒の、真ん中から端まで（かかとの後ろを通る） */
function frame({ back, seat }: Bench, rear = -0.6, half = 0.27): Gear {
  const under = addScaled(seat.point, seat.along, 0.2), rest = addScaled(addScaled(back.point, back.along, 0.4), back.normal, -0.12), front = under[2] + 0.1;
  return gear('枠', [
    strut([0, 0.03, rear], [0, 0.03, front], 0.07), strut([-half, 0.03, front], [half, 0.03, front]), strut([-0.27, 0.03, rear], [0.27, 0.03, rear]),
    strut([0, 0.03, under[2]], [0, under[1] - 0.09, under[2]], 0.07), strut([0, 0.03, Math.min(rest[2], rear + 0.1)], rest), strut(rest, addScaled(rest, back.along, 0.24), 0.05), strut(addScaled(rest, back.along, 0.1), addScaled(addScaled(rest, back.along, 0.1), back.normal, 0.05), 0.07),
  ]);
}
/** 重りの束と、lift だけ持ち上がった重り */
const weights = (at: Vec3, lift: number, height = 1.5): Gear[] => [stack(at, height), weight(at, lift)];
/** 座面の横の握りと、それを持つ腕（肘を軽く曲げて、ちょうど届く所に付ける）。seat = 座面の高さ、tilt = 握りの前を上げる角度（手首がまっすぐになる向き） */
function sideGrips(body: TorsoSpec, seat: number, tilt: number): { gear: Gear; arms: ArmReach } {
  const y = seat + 0.045, x = 0.265, thumb = aim(90 + tilt), arms = (at: number): ArmReach => ({ grip: [x, y, at], thumb, elbow: [0.5, -0.1, -1] }), shoulder = shoulderOf(body)[2];
  const z = find(shoulder + 0.02, shoulder + 0.55, at => 22 - armOf(body, arms(at)).state.bend), p = (s: number): Vec3 => addScaled([x, y, z], thumb, s), root: Vec3 = [x, y - 0.13, p(-0.07)[2] - 0.02];
  return { gear: gear('横の握り', mirrorParts([rod(p(-0.07), p(0.07), 0.016, 'steel', { hold: true }), rod(p(0.066), p(0.078), 0.021, 'dark'), strut(p(-0.07), root, 0.03, GHOST), strut([0, root[1], root[2]], root, 0.04, GHOST)])), arms: arms(z) };
}

// ---------- 脚のマシン ----------

/**
 * 膝の軸で回る腕と、足首のすぐ上に当たる丸いパッド。膝を伸ばした形で作る（膝の曲げの分だけ turned で回す）。
 * front = すねの前に当てる（腕は右側）。省くと、ふくらはぎの側に当てる。腕は左側の、ふくらはぎのすぐ後ろを通す（真横から見ても、パッドが膝の軸につながって見え、ふくらはぎも隠れない）。
 * 左側の輪と腕は、体の手前に来るので、小さく細くする（膝と、もも裏の光を隠さない）
 */
function shinArm(knee: Vec3, thigh: Vec3, front: boolean): Gear {
  const e = norm([0, thigh[1], thigh[2]]), r = 0.055, off = front ? SKIN.shinFront + r - PRESS : -(SKIN.shinBack + r - PRESS), l = SIZE.shin * 0.82, side = front ? -0.235 : 0.235;
  const p = (x: number, along: number, up: number): Vec3 => addScaled(addScaled([x, knee[1], knee[2]], e, along), above(e), up);
  return gear('パッドの腕', [
    rod(p(side - 0.03, 0, 0), p(side + 0.03, 0, 0), front ? 0.07 : 0.042, 'dark', { ghost: true }), rod(p(side - 0.036, 0, 0), p(side + 0.036, 0, 0), 0.026, 'steel', { ghost: true }),
    ...(front ? [strut(p(side, 0, 0), p(side, l - 0.05, off * 0.6), 0.05, GHOST), strut(p(side, l - 0.08, off * 0.5), p(side, l, off), 0.045, GHOST)] : [strut(p(side, 0, 0), p(side, 0.17, off), 0.034, GHOST), strut(p(side, 0.16, off), p(side, l + 0.01, off), 0.034, GHOST)]),
    rod(p(side * 1.12, l, off), p(-side * 0.85, l, off), 0.013, 'steel', { ghost: true }), rod(p(-0.185, l, off), p(0.185, l, off), r, 'pad'),
  ]);
}
/** 膝の軸を支える柱。s = 1 が左側、-1 が右側（shinArm の腕と同じ側）。y・z = 柱の足もと（体の真ん中から横へ出した棒の先） */
const axlePost = (knee: Vec3, s: number, y: number, z: number): Gear => gear('軸の柱', [
  strut([s * 0.3, y, z], [s * 0.3, knee[1], knee[2]], 0.055, GHOST), strut([0, y, z], [s * 0.33, y, z], 0.055, GHOST), rod([s * 0.31, knee[1], knee[2]], [s * 0.255, knee[1], knee[2]], 0.03, 'steel', { ghost: true }),
]);

/** レッグエクステンション。角度は膝の曲げ。座面の前を少し上げて、上げ切った所で、太ももとすねが水平に近くなるようにする */
export function legExtension({ from = 95, to = -1 }: Range = {}): Machine {
  const chair = bench({ back: 78, tilt: 7, height: 0.52, depth: 0.385, length: 0.74, width: 0.38, bare: true, name: SEAT }), body = sitOn(chair, { neck: 6 });
  const thigh = thighOn(chair, body), { knee } = legOf(body, { thigh, bend: 90 }), arm = shinArm(knee, thigh, true), side = sideGrips(body, 0.52, 25), still = [chair, frame(chair), side.gear, axlePost(knee, -1, 0.03, knee[2] - 0.16)];
  return {
    chair,
    at: t => {
      const bend = mix(from, to, t);
      return { ...body, legs: { thigh, bend, ankle: 5, out: 6 }, arms: side.arms, touch: [...SEATED, { part: 'shin', gear: arm.name }], gear: [...still, turned(arm, knee, X, bend), ...weights([0, 0, -0.74], (from - bend) * DEG * 0.1)] };
    },
  };
}

/** レッグカール（座って行う形）。角度は膝の曲げ。太ももは、上からパッドで押さえる */
export function legCurl({ from = -1, to = 105 }: Range = {}): Machine {
  const chair = bench({ back: 74, tilt: 7, height: 0.58, depth: 0.355, length: 0.74, width: 0.38, bare: true, name: SEAT }), body = sitOn(chair, { neck: 8 });
  const thigh = thighOn(chair, body), { knee } = legOf(body, { thigh, bend: 90 }), arm = shinArm(knee, thigh, false), side = sideGrips(body, 0.58, 28);
  const [, y, z] = addScaled(addScaled(body.hips, thigh, SIZE.thigh * 0.72), above(thigh), SKIN.thighFront + 0.05 - PRESS);
  const press = gear('太もものパッド', [rod([-0.175, y, z], [0.175, y, z], 0.05, 'pad'), rod([0.3, y, z], [-0.19, y, z], 0.013, 'steel', { ghost: true }), strut([0.3, y, z], [0.3, knee[1], knee[2]], 0.034, GHOST)]);
  // 巻いた所で、ローラーが座面の下へ入ってくるので、座面を支える柱は後ろに立てる。軸は、その柱から斜めに支える（床から立てると、巻いた所で、すねと足首と、もも裏の光を隠す）
  const { seat } = chair, still = [chair, frame({ ...chair, seat: { ...seat, point: addScaled(seat.point, seat.along, -0.09) } }), side.gear, axlePost(knee, 1, 0.38, 0.05), press];
  return {
    chair,
    at: t => {
      const bend = mix(from, to, t);
      return { ...body, legs: { thigh, bend, ankle: 5, out: 6 }, arms: side.arms, touch: [...SEATED, { part: 'shin', gear: arm.name }, { part: 'thigh', gear: press.name }], gear: [...still, turned(arm, knee, X, bend), ...weights([0, 0, -0.78], (bend - from) * DEG * 0.1)] };
    },
  };
}

/** 45度のレッグプレス。角度は膝の曲げ。width = 足の間隔、out = つま先の開き、high = 足を置く高さ（板の真ん中から、頭の方へ＋） */
export function legPress({ from = 10, to = 90, width = 0.32, out = 12, high = 0.05 }: Range & { width?: number; out?: number; high?: number } = {}): Machine {
  const chair = bench({ back: 30, tilt: 16, height: 0.32, depth: 0.24, length: 0.84, width: 0.4, bare: true, name: SEAT }), body = sitOn(chair, { neck: -6 }), side = sideGrips(body, 0.33, 60);
  const push = norm([0, 1, 1]), across = norm([0, 1, -1]), RAIL = -0.3;
  /** 股関節から、板の方へ s・頭の方へ h の点 */
  const p = (x: number, h: number, s: number): Vec3 => addScaled(addScaled([x, body.hips[1], body.hips[2]], across, h), push, s);
  // 板は、つま先の側を少し向こうへ倒す（深く曲げても、足首に無理がない）。f = 板の上の点（t = つま先の方へ、back = 板の裏へ）
  const toe = aim(225 - 10), up = aim(-45 - 10), f = (x: number, t: number, back = 0): Vec3 => addScaled(addScaled(p(x, 0.08, 0), toe, t), up, -back);
  const legs = (s: number): LegPlant => ({ sole: addScaled(f(width / 2, high), push, s), out, up, toe, moving: true });
  const slide = (bend: number): number => find(0.4, 0.95, s => bend - legOf(body, legs(s)).bend), a = slide(from), b = slide(to);

  const sled = joined('そり', footPlate(f(0, 0), up, toe, [0.62, 0.46]), gear('', [
    ...mirrorParts([
      strut(p(0.35, RAIL, 0.02), p(0.35, RAIL, 0.44), 0.07), strut(p(0.35, RAIL, 0.32), f(0.25, 0.02, 0.055), 0.05), strut(f(0.25, -0.2, 0.055), f(0.25, 0.2, 0.055), 0.05),
      rod(p(0.3, -0.08, 0.26), p(0.62, -0.08, 0.26), 0.025, 'steel', { ghost: true }), rod(p(0.42, -0.08, 0.26), p(0.475, -0.08, 0.26), PLATE_R, 'plate', { ghost: true }), rod(p(0.478, -0.08, 0.26), p(0.51, -0.08, 0.26), 0.037, 'dark', { ghost: true }),
    ]),
    strut(p(-0.35, RAIL, 0.1), p(0.35, RAIL, 0.1), 0.05), strut(p(-0.35, RAIL, 0.36), p(0.35, RAIL, 0.36), 0.05),
  ]));
  const low = p(0.35, RAIL, -0.08), top = p(0.35, RAIL, 1.42), rest = addScaled(addScaled(chair.back.point, chair.back.along, 0.5), chair.back.normal, -0.085);
  const bar = (y: number, z: number, thick = 0.06): ReturnType<typeof strut> => strut([-0.35, y, z], [0.35, y, z], thick);
  const base = gear('枠', [
    ...mirrorParts([rod(low, top, 0.024, 'steel', { ghost: true, veil: true }), strut([0.35, 0.03, -0.72], [0.35, 0.03, top[2] + 0.06]), strut([0.35, 0.03, top[2]], [0.35, top[1] + 0.02, top[2]]), strut([0.35, 0.03, low[2]], low), strut([0.18, 0.03, rest[2]], [0.14, rest[1], rest[2]], 0.05)]),
    bar(0.03, -0.72), bar(0.03, top[2]), bar(top[1], top[2]), bar(0.12, 0.02, 0.05), strut([0, 0.12, 0.02], [0, 0.27, 0]), bar(0.03, rest[2]),
  ]);
  return {
    chair,
    at: t => { const s = mix(a, b, t); return { ...body, legs: legs(s), arms: side.arms, touch: [...SEATED, { part: 'foot', gear: sled.name }], gear: [chair, base, side.gear, { ...sled, at: scale(push, s) }] }; },
  };
}

// ---------- 胸・肩のマシン ----------

/** 椅子（座面の高さ 0.41）に座って、足を床に置く */
const FEET = feet({ width: 0.36, z: 0.43, out: 14 });

/** チェストプレス。角度は肘の曲げ（from = 握りが胸の横、to = 前へ伸ばした所）。width = 始めの握りの間隔。握りは、足もとの軸で回る腕の先に付き、前へ行くほど少し寄る */
export function chestPress({ from = 126, to = 12, width = 0.56 }: Range & { width?: number } = {}): Machine {
  const chair = bench({ back: 80, height: 0.41, length: 0.8, width: 0.32, bare: true, name: SEAT }), body = sitOn(chair), chest = torso(body).at(SPOT.barOnChest);
  const go = norm([-0.1, 0, 1]), axis = cross(Y, go), lean = 20; // lean = 始めに、腕が後ろへ倒れている角度
  // 握りは、肩の 14cm 下（胸の真ん中の、少し下）。これより高いと、前腕を床と平行にそろえたときに、肘が肩の高さへ近づく
  const start: Vec3 = [width / 2, chest[1] - 0.03, chest[2] + 0.03], r = (start[1] - 0.04) / Math.cos(lean * DEG), pivot = add(start, qRot(qAxis(axis, -lean), [0, -r, 0])), at = (deg: number): Vec3 => add(pivot, qRot(qAxis(axis, deg), [0, r, 0]));
  const arms = (deg: number): ArmReach => ({ grip: at(deg), thumb: scale(axis, -1), elbow: [1, -0.6, -0.8], wrist: 14 }); // 手首を少し反らして、握りの軸を、前腕の線に近づける
  const turnFor = (bend: number): number => find(-lean - 6, 40, deg => bend - armOf(body, arms(deg)).state.bend), a = turnFor(from), b = turnFor(to);

  const hand = add(pivot, [0, r, 0]), out = (y: number): Vec3 => addScaled(add(pivot, [0, y, 0]), axis, 0.1);
  const arm = joined('押す腕', lever([out(0), addScaled(out(r - 0.1), go, 0.08), addScaled(hand, axis, 0.07)], axis, 0.024), grip(hand, axis)), other = mirrored(arm), axis2: Vec3 = [axis[0], -axis[1], -axis[2]], pivot2: Vec3 = [-pivot[0], pivot[1], pivot[2]];
  // 腕の軸は、足の外側の床の棒に付ける。左右をつなぐのは、かかとの後ろの棒（枠）
  const base = out(0), still = [chair, frame(chair, undefined, base[0]), gear('腕の枠', mirrorParts([strut([base[0], 0.03, 0.15], [base[0], 0.03, base[2] + 0.08], 0.07)]))];
  return {
    chair,
    at: t => { const deg = mix(a, b, t); return { ...body, legs: FEET, arms: arms(deg), touch: SEATED, gear: [...still, turned(arm, pivot, axis, deg), turned(other, pivot2, axis2, deg), ...weights([0, 0, -0.76], (deg - a) * DEG * 0.3)] }; },
  };
}

/** ペックデックフライ。角度は、腕の開き（0 = まっすぐ前、90 = 真横）。縦の握りが、肩の真上の軸で回る腕から下がる */
export function pecDeck({ from = 82, to = -9 }: Range = {}): Machine {
  const chair = bench({ back: 86, height: 0.41, length: 0.8, width: 0.3, bare: true, name: SEAT }), body = sitOn(chair), [x, top, z] = shoulderOf(body, [1, 0, 0.2]);
  const y = top - 0.09, r = 0.58, bar = top + 0.42, pivot: Vec3 = [x, y, z];
  const arms = (deg: number): ArmReach => { const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG); return { grip: add(pivot, [r * s, 0, r * c]), thumb: Y, elbow: [c, -0.35, -s] }; };
  const arm = joined('開く腕', lever([[x, bar, z], [x, bar, z + r - 0.05], [x, bar - 0.05, z + r], [x, y + 0.06, z + r]], Y), grip([x, y, z + r], Y, 0.15)), other = mirrored(arm);
  const still = [chair, frame(chair), gear('柱', [strut([0, 0.03, -0.36], [0, bar + 0.02, -0.36], 0.08), strut([0, bar + 0.04, -0.76], [0, bar + 0.04, z], 0.07), strut([-x - 0.05, bar + 0.04, z], [x + 0.05, bar + 0.04, z], 0.07)])];
  return {
    chair,
    at: t => { const deg = mix(from, to, t); return { ...body, legs: FEET, arms: arms(deg), touch: SEATED, gear: [...still, turned(arm, pivot, Y, deg), turned(other, [-x, y, z], Y, -deg), ...weights([0, 0, -0.76], (from - deg) * DEG * 0.1)] }; },
  };
}

/** マシンラテラルレイズ。角度は、腕を横へ上げた角度（0 = 真下、90 = 真横）。肘を曲げ、肘の外側に当たるパッドを押し上げる */
export function lateralRaise({ from = 14, to = 88 }: Range = {}): Machine {
  const chair = bench({ back: 86, height: 0.41, length: 0.72, width: 0.28, bare: true, name: SEAT }), body = sitOn(chair), half = (from + to) / 2;
  // 腕は、真横より 11度前の面で上げる（肘が、肩の少し前に来る）。L = その面の横の向き、A = 面に直角な、回る軸。前腕も A の向きにそろえるので、いつも床と平行
  const front = 11, L = aside(90, front), A = cross(L, Y), outOf = (deg: number): Vec3 => aside(deg + 90, front);
  const arms = (deg: number): ArmSwing => ({ upper: aside(deg, front), bend: 90, toward: addScaled(A, outOf(deg), -0.16), turn: 90 });
  // 腕を上げると肩も動く。だから、肘の通る弧から、軸の位置を決める
  const elbow = (deg: number): Vec3 => { const p = armOf(body, arms(deg)).elbow; return [dot(p, L), p[1], dot(p, A)]; }, [cx, cy] = circle(elbow(from), elbow(half), elbow(to));
  const swing = (deg: number): number => { const e = elbow(deg); return Math.atan2(e[0] - cx, cy - e[1]) / DEG; };
  const m = armOf(body, arms(half)), { grip: hand, thumb } = m.state, out = outOf(half), back = -0.3, pivot = add(add(scale(L, cx), [0, cy, 0]), scale(A, elbow(half)[2] + back));
  /** 肘から、前腕の先へ s、皮ふの外へ off の所 */
  const by = (s: number, off: number): Vec3 => addScaled(addScaled(m.elbow, A, s), out, off);
  // パッドは、背もたれといっしょにガラスにする（黒いままだと、後ろから見たときに前腕を全部隠して、手だけが浮いて見える）
  const press = pad(by(0.07, SKIN.elbowOut - PRESS), scale(out, -1), A, [0.11, 0.2, 0.05]), clear = { ...press, parts: press.parts.map(p => ({ ...p, veil: 'with' as const })) };
  const arm = joined('上げる腕', lever([pivot, by(back, 0.05), by(0, 0.125), by(0.2, 0.12), addScaled(hand, thumb, -0.075)], A, 0.02), clear, grip(hand, thumb, 0.13)), other = mirrored(arm);
  const [px, , pz] = pivot, still = [chair, frame(chair), gear('柱', [strut([0, 0.03, pz - 0.1], [0, cy + 0.05, pz - 0.1], 0.08), strut([-px - 0.06, cy, pz - 0.07], [px + 0.06, cy, pz - 0.07], 0.07)])];
  return {
    chair,
    at: t => { const deg = mix(from, to, t), s = swing(deg) - swing(half); return { ...body, legs: FEET, arms: arms(deg), touch: [...SEATED, { part: 'foreArm', gear: arm.name }], gear: [...still, turned(arm, pivot, A, s), turned(other, flip(pivot), flip(A), -s), ...weights([0, 0, -0.76], (deg - from) * DEG * 0.1)] }; },
  };
}
/** 正面から見て、3つの点を通る円の中心 */
function circle(a: Vec3, b: Vec3, c: Vec3): readonly [number, number] {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1])), q = (p: Vec3): number => p[0] ** 2 + p[1] ** 2;
  return [(q(a) * (b[1] - c[1]) + q(b) * (c[1] - a[1]) + q(c) * (a[1] - b[1])) / d, (q(a) * (c[0] - b[0]) + q(b) * (a[0] - c[0]) + q(c) * (b[0] - a[0])) / d];
}

// ---------- ケーブル ----------

/** ケーブルの柱の一式（ロウ・フェイスプル・プレスダウン）。pulley = 滑車、start = 始めの姿勢で、取っ手とケーブルがつながる所。返る関数に、今つながっている所を渡すと、柱・ケーブル・持ち上がる重りになる */
export function cableStation(pulley: Vec3, start: Vec3): (tie: Vec3) => Gear[] {
  const tower = cableTower(pulley), slack = dist(pulley, start);
  return tie => [tower, cable(pulley, tie), ...weights([pulley[0], 0, pulley[2] + 0.36], Math.max(0, dist(pulley, tie) - slack), 2.2)];
}

/** シーテッドロウの、低い座面と足の板。body・legs は、膝を軽く曲げて座った形（knee = 膝の曲げ、lean = 胴の傾き）。ケーブルは cableStation(pulley, …) で足す */
export function rowSeat({ knee = 26, lean = 0 }: { knee?: number; lean?: number } = {}): { gear: readonly Gear[]; seat: Surface; body: TorsoSpec; legs: LegPlant; pulley: Vec3 } {
  const height = 0.42, chair = bench({ height, width: 0.36, length: 0.86, bare: true, name: SEAT }), body = sitAt(chair.seat, { lean });
  const up = norm([0, 0.32, -1]), toe = norm([0, 1, 0.32]), legs = (z: number): LegPlant => ({ sole: [0.13, 0.35, z], out: 8, up, toe }), z = find(0.5, 0.95, s => knee - legOf(body, legs(s)).bend);
  const plates = joined('足の板', ...[0.13, -0.13].map(x => footPlate([x, 0.34, z], up, toe, [0.17, 0.32])));
  const base = gear('枠', [
    strut([0, 0.03, -0.5], [0, 0.03, z + 0.5], 0.07), strut([-0.25, 0.03, -0.46], [0.25, 0.03, -0.46]), strut([0, 0.03, -0.36], [0, height - 0.09, -0.36]), strut([0, 0.03, 0.12], [0, height - 0.09, 0.12]),
    // 足の板の支え: 床の横木から、左右の板の真裏に1本ずつ立てる（斜め後ろから見ても、奥の板が宙に浮いて見えない）
    strut([-0.24, 0.03, z - 0.04], [0.24, 0.03, z - 0.04]), ...[0.13, -0.13].map(x => strut([x, 0.03, z - 0.042], [x, 0.42, z + 0.083], 0.05)), strut([-0.18, 0.27, z + 0.08], [0.18, 0.27, z + 0.08], 0.05),
  ]);
  return { gear: [chair, base, plates], seat: chair.seat, body, legs: legs(z), pulley: [0, 0.72, z + 0.42] };
}
