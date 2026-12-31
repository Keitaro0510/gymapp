// 器具のデータ（three を読まない）。形は「棒（rod）」と「箱（box）」の組み合わせだけ。
// 1つの形を、描く（props.ts）のと、体との当たりを確かめる（check.ts）のとの両方に使う。
// 座標は W（床が y=0、体の左が＋x、前が＋z。単位 m）。寸法は本物に合わせる
import type { Quat, Vec3 } from './skeleton.ts';
import { add, addScaled, cross, dist, len, lerp, norm, qAxis, qFrame, qRot, scale, sub, DEG, IDENTITY } from './math.ts';

/** 見た目。steel = 明るい金属（握る所）、dark = 暗い金属（枠・重り）、plate = 半透明の丸い重り、pad = クッション、cable = 細いひも */
export type Look = 'steel' | 'dark' | 'plate' | 'pad' | 'cable';

interface PartBase {
  look: Look;
  /** 握ってよい所（checkMove が、手が離れていないかを見る） */
  hold?: boolean;
  /** 体との当たりを確かめない（奥にある柱など） */
  ghost?: boolean;
}
/** 棒・円柱・円板: 両端の真ん中と、半径 */
export interface Rod extends PartBase { shape: 'rod'; from: Vec3; to: Vec3; r: number }
/** 箱（角は丸く描く）: 真ん中・大きさ（横 x・高さ y・奥行き z）・回転 */
export interface Box extends PartBase { shape: 'box'; at: Vec3; size: Vec3; q?: Quat }
export type Part = Rod | Box;

/** 器具1つ。parts は、at・q で置く前の形（置き方を変えても同じ配列のままなら、描く側は動かすだけで済む） */
export interface Gear {
  name: string;
  parts: readonly Part[];
  at?: Vec3;
  q?: Quat;
}

type Extra = Omit<Partial<PartBase>, 'look'>;
export const rod = (from: Vec3, to: Vec3, r: number, look: Look = 'dark', extra: Extra = {}): Rod => ({ shape: 'rod', from, to, r, look, ...extra });
export const box = (at: Vec3, size: Vec3, look: Look = 'dark', q?: Quat, extra: Extra = {}): Box => ({ shape: 'box', at, size, look, ...(q ? { q } : {}), ...extra });
/** 折れ線の棒（EZバー・曲がった取っ手） */
export const bent = (points: readonly Vec3[], r: number, look: Look = 'steel', extra: Extra = {}): Rod[] =>
  points.slice(1).map((p, i) => rod(points[i]!, p, r, look, extra));
/** 器具をまとめて、1つの名前にする */
export const gear = (name: string, parts: readonly Part[], at?: Vec3, q?: Quat): Gear => ({ name, parts, ...(at ? { at } : {}), ...(q ? { q } : {}) });
/** 置き場所を変える（形はそのまま） */
export const put = (g: Gear, at: Vec3, q: Quat = IDENTITY): Gear => ({ ...g, at, q });
/** 置いたあとの、部品の実際の位置 */
export function placed(g: Gear): Part[] {
  if (!g.at && !g.q) return [...g.parts];
  const q = g.q ?? IDENTITY, at = g.at ?? [0, 0, 0] as Vec3, move = (p: Vec3): Vec3 => add(at, qRot(q, p));
  return g.parts.map(p => (p.shape === 'rod' ? { ...p, from: move(p.from), to: move(p.to) } : { ...p, at: move(p.at), q: p.q ? mulQ(q, p.q) : q }));
}
const mulQ = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
/** 左右対称の部品を、左の分から作る */
export const mirrorParts = (parts: readonly Part[]): Part[] => [...parts, ...parts.map(p => (p.shape === 'rod'
  ? { ...p, from: flipX(p.from), to: flipX(p.to) }
  : { ...p, at: flipX(p.at), ...(p.q ? { q: [p.q[0], -p.q[1], -p.q[2], p.q[3]] as const } : {}) }))];
const flipX = (v: Vec3): Vec3 => [-v[0], v[1], v[2]];

// ---------- 手に持つもの ----------

/** 重り（丸い板）の半径。45cm の板は 0.225。床に置いたバーの高さも、これになる */
export const PLATE_R = 0.225;

/** バーベル。長さ 2.2m・太さ 28mm、重りは直径 45cm。真ん中が at に来る（棒は左右に長い） */
export function barbell(at: Vec3 = [0, 0, 0], opt: { plate?: number; name?: string } = {}): Gear {
  return put(opt.plate === undefined && !opt.name ? BARBELL : { ...makeBarbell(opt.plate ?? PLATE_R), name: opt.name ?? 'バーベル' }, at);
}
function makeBarbell(plate: number): Gear {
  const side: Part[] = [
    rod([0.655, 0, 0], [0.685, 0, 0], 0.036, 'dark'),
    rod([0.685, 0, 0], [1.1, 0, 0], 0.025, 'steel'),
    ...(plate ? [rod([0.687, 0, 0], [0.735, 0, 0], plate, 'plate'), rod([0.737, 0, 0], [0.76, 0, 0], 0.036, 'dark')] : []),
  ];
  return gear('バーベル', [rod([-0.655, 0, 0], [0.655, 0, 0], 0.014, 'steel', { hold: true }), ...mirrorParts(side)]);
}
const BARBELL = makeBarbell(PLATE_R);

/**
 * EZバー（長さ 1.2m）。握る所は、外へ行くほど上がる。立って下から握る（カール）と、手が少し内を向く。
 * 握る所の真ん中: 広い方 EZ_GRIP.wide・狭い方 EZ_GRIP.narrow（x・y は、バーの真ん中から）。親指の向きは EZ_GRIP.*.thumb（下から握るとき）
 */
export function ezBar(at: Vec3 = [0, 0, 0], q: Quat = IDENTITY): Gear { return put(EZ, at, q); }
const EZ_POINTS: readonly Vec3[] = [[0, 0.012, 0], [0.045, 0.012, 0], [0.09, -0.012, 0], [0.205, 0.03, 0], [0.26, 0, 0], [0.4, 0, 0]];
const EZ = gear('EZバー', mirrorParts([
  ...bent(EZ_POINTS, 0.0135, 'steel', { hold: true }),
  rod([0.4, 0, 0], [0.42, 0, 0], 0.03, 'dark'), rod([0.42, 0, 0], [0.6, 0, 0], 0.025, 'steel'),
  rod([0.422, 0, 0], [0.46, 0, 0], 0.115, 'plate'), rod([0.462, 0, 0], [0.48, 0, 0], 0.034, 'dark'),
]));
export const EZ_GRIP = {
  /** 外側の斜めの所（手の間隔 約 33cm） */
  wide: { x: 0.165, y: 0.0154, thumb: norm([0.115, 0.042, 0]) },
  /** 内側の斜めの所（手の間隔 約 25cm） */
  narrow: { x: 0.125, y: 0.0008, thumb: norm([0.115, 0.042, 0]) },
} as const;

/** ダンベル（1つ 10kg くらい）。at は握りの中心、axis は握る棒の向き */
export function dumbbell(at: Vec3 = [0, 0, 0], axis: Vec3 = [1, 0, 0], name = 'ダンベル'): Gear {
  return { ...DUMBBELL, name, at, q: qFrame([1, 0, 0], [0, 1, 0], axis, Math.abs(axis[1]) > 0.9 * len(axis) ? [0, 0, 1] : [0, 1, 0]) };
}
const DUMBBELL = gear('ダンベル', [
  rod([-0.066, 0, 0], [0.066, 0, 0], 0.015, 'steel', { hold: true }),
  ...mirrorParts([rod([0.066, 0, 0], [0.078, 0, 0], 0.03, 'dark'), rod([0.078, 0, 0], [0.142, 0, 0], 0.064, 'dark'), rod([0.142, 0, 0], [0.15, 0, 0], 0.026, 'steel')]),
]);

/** ケーブルの先に付ける、まっすぐな短いバー（トライセプスプレスダウンなど。長さ 0.5m） */
export const cableBar = (at: Vec3, length = 0.5): Gear => gear('ケーブルのバー', [
  rod([-length / 2, 0, 0], [length / 2, 0, 0], 0.014, 'steel', { hold: true }), rod([0, 0, 0], [0, 0.035, 0], 0.012, 'dark', { ghost: true }),
], at);
/** ラットプルダウンの長いバー（長さ 1.2m。両端が下に曲がる）。at は真ん中 */
export const latBar = (at: Vec3): Gear => put(LAT_BAR, at);
const LAT_BAR = gear('ラットバー', [
  rod([-0.46, 0, 0], [0.46, 0, 0], 0.014, 'steel', { hold: true }), ...mirrorParts([rod([0.46, 0, 0], [0.6, -0.055, 0], 0.014, 'steel', { hold: true })]),
  rod([0, 0, 0], [0, 0.05, 0], 0.012, 'dark', { ghost: true }),
]);
/** 縦に平行に握る、狭い取っ手（シーテッドロウなど）。at は両手の真ん中、pull はケーブルの方。両手の間隔は width */
export function closeGrip(at: Vec3, pull: Vec3 = [0, 0, 1], width = 0.13): Gear {
  const w = width / 2;
  return { ...gear('取っ手', [
    ...mirrorParts([rod([w, -0.06, 0], [w, 0.06, 0], 0.014, 'steel', { hold: true }), rod([w, 0.055, 0], [0, 0.02, 0.13], 0.008, 'dark', { ghost: true }), rod([w, -0.055, 0], [0, -0.02, 0.13], 0.008, 'dark', { ghost: true })]),
    rod([0, 0, 0.12], [0, 0, 0.16], 0.014, 'dark', { ghost: true }),
  ]), at, q: qFrame([0, 0, 1], [0, 1, 0], pull, [0, 1, 0]) };
}
/** 片手の取っ手。at は握りの中心、thumb は握る棒の向き、pull はケーブルの方 */
export function handle(at: Vec3, thumb: Vec3, pull: Vec3, name = '取っ手'): Gear {
  return { ...gear(name, [rod([-0.06, 0, 0], [0.06, 0, 0], 0.015, 'steel', { hold: true }), ...mirrorParts([rod([0.06, 0, 0], [0, 0, 0.13], 0.006, 'dark', { ghost: true })])]), at, q: qFrame([1, 0, 0], [0, 0, 1], thumb, pull) };
}
/** ロープ（フェイスプル・プレスダウン）。knot はケーブルとつながる所、hands は両手の握りの中心。端の玉は、握りの先に付く */
export function rope(knot: Vec3, hands: { L: Vec3; R: Vec3 }): Gear {
  const strand = (h: Vec3): Part[] => { const d = norm(sub(h, knot)), end = addScaled(h, d, 0.075); return [rod(knot, end, 0.013, 'cable', { hold: true }), rod(addScaled(end, d, -0.012), addScaled(end, d, 0.02), 0.024, 'dark')]; };
  return gear('ロープ', [...strand(hands.L), ...strand(hands.R)]);
}
/** ケーブル（細いひも） */
export const cable = (from: Vec3, to: Vec3): Gear => gear('ケーブル', [rod(from, to, 0.0035, 'cable', { ghost: true })]);

/** 腹筋のローラー。at は輪の真ん中（床の上なら y = WHEEL_R） */
export const WHEEL_R = 0.095;
export const abWheel = (at: Vec3): Gear => gear('ローラー', [
  rod([-0.022, 0, 0], [0.022, 0, 0], WHEEL_R, 'dark'), rod([-0.17, 0, 0], [0.17, 0, 0], 0.014, 'steel', { hold: true }),
], at);

// ---------- 台・ベンチ・座面 ----------

/** 平らな面（クッションの上・床）。point は面の上の点、normal は体の側へ向かう向き、along は面に沿った、頭（または体の前）の方 */
export interface Surface { point: Vec3; normal: Vec3; along: Vec3; gear: string }
/** 床 */
export const FLOOR: Surface = { point: [0, 0, 0], normal: [0, 1, 0], along: [0, 0, -1], gear: '床' };

export interface Bench extends Gear {
  /** 背中を付ける面（along は頭の方） */
  back: Surface;
  /** お尻を乗せる面（along は体の前の方）。平らなベンチでは back と同じ高さ */
  seat: Surface;
}
export interface BenchOptions {
  /** 背もたれの角度。0 = 平ら、30〜45 = 斜め、80〜90 = 座って背を立てる */
  back?: number;
  /** 座面の、前を上げる角度（省くと、背もたれが斜めのときだけ 12） */
  tilt?: number;
  /** 座面（平らなベンチでは台の上）の高さ。平ら 0.43、斜め 0.45 */
  height?: number;
  /** クッションの幅 */
  width?: number;
  /** 背もたれの長さ */
  length?: number;
  /** 座面の奥行き */
  depth?: number;
  /** 前後の位置（お尻の真ん中あたり） */
  z?: number;
  name?: string;
  /** 脚（床まで）を描かない（マシンの一部にするとき） */
  bare?: boolean;
}
const PAD = 0.07;
/** ベンチ・椅子。頭は −z の側、足は ＋z の側（座ると ＋z を向く） */
export function bench(opt: BenchOptions = {}): Bench {
  const back = opt.back ?? 0, flat = back < 5, z = opt.z ?? 0, w = opt.width ?? 0.29, name = opt.name ?? 'ベンチ';
  const height = opt.height ?? (flat ? 0.43 : 0.45), tilt = opt.tilt ?? (flat || back > 75 ? 0 : 12);
  if (flat) {
    const length = opt.length ?? 1.22, mid = z + 0.28 - length / 2;
    const parts: Part[] = [box([0, height - PAD / 2, mid], [w, PAD, length], 'pad')];
    if (!opt.bare) parts.push(...stand(height - PAD, [mid - length / 2 + 0.16, mid + length / 2 - 0.2]));
    const s: Surface = { point: [0, height, z], normal: [0, 1, 0], along: [0, 0, -1], gear: name };
    return { ...gear(name, parts), back: s, seat: { ...s, along: [0, 0, 1] } };
  }
  // 背もたれと座面が合わさる角（お尻の後ろ）
  const hinge: Vec3 = [0, height, z - 0.12];
  const up: Vec3 = [0, Math.sin(back * DEG), -Math.cos(back * DEG)], nb: Vec3 = [0, Math.cos(back * DEG), Math.sin(back * DEG)];
  const fw: Vec3 = [0, Math.sin(tilt * DEG), Math.cos(tilt * DEG)], ns: Vec3 = [0, Math.cos(tilt * DEG), -Math.sin(tilt * DEG)];
  const length = opt.length ?? 0.82, depth = opt.depth ?? 0.4;
  const backMid = addScaled(addScaled(hinge, up, length / 2 + 0.03), nb, -PAD / 2), seatMid = addScaled(addScaled(hinge, fw, depth / 2 + 0.02), ns, -PAD / 2);
  const parts: Part[] = [box(backMid, [w, length, PAD], 'pad', qAxis([1, 0, 0], back - 90)), box(seatMid, [w + 0.04, PAD, depth], 'pad', qAxis([1, 0, 0], -tilt))];
  if (!opt.bare) {
    const under = addScaled(backMid, nb, -PAD / 2 - 0.02), foot: Vec3 = [0, 0.03, Math.min(under[2], hinge[2] - 0.35)];
    parts.push(...stand(height - PAD - 0.02, [z + 0.1]), rod(under, foot, 0.022, 'dark'), rod([0, 0.04, z + 0.1], foot, 0.024, 'dark'), rod([-0.24, 0.028, foot[2]], [0.24, 0.028, foot[2]], 0.026, 'dark'));
  }
  return { ...gear(name, parts), back: { point: hinge, normal: nb, along: up, gear: name }, seat: { point: hinge, normal: ns, along: fw, gear: name } };
}
/** ベンチの脚: 真ん中の柱と、床の横棒 */
const stand = (top: number, zs: readonly number[]): Part[] => [
  ...zs.flatMap(z => [rod([0, 0.03, z], [0, top, z], 0.026, 'dark'), rod([-0.22, 0.028, z], [0.22, 0.028, z], 0.026, 'dark')]),
  ...(zs.length > 1 ? [box([0, top - 0.03, (zs[0]! + zs[zs.length - 1]!) / 2], [0.06, 0.05, Math.abs(zs[0]! - zs[zs.length - 1]!)], 'dark')] : []),
];

/** 台（踏み台・ボックス）。at は上の面の真ん中 */
export const step = (at: Vec3, size: readonly [number, number] = [0.6, 0.35], name = '台'): Gear & { top: Surface } =>
  ({ ...gear(name, [box([at[0], at[1] / 2, at[2]], [size[0], at[1], size[1]], 'dark')]), top: { point: at, normal: [0, 1, 0], along: [0, 0, 1], gear: name } });
/** 床に敷くマット */
export const mat = (z = 0, length = 1.9): Gear => gear('マット', [box([0, 0.006, z], [0.62, 0.012, length], 'pad', undefined, { ghost: true })]);

// ---------- マシンの部品（寸法を変えて組み合わせる） ----------

/** 丸いパッド（すね・太もも・足首・ひじに当てる）。at は真ん中、axis は長い方の向き */
export const roller = (at: Vec3, axis: Vec3 = [1, 0, 0], length = 0.4, r = 0.055, name = 'パッド'): Gear => {
  const h = scale(norm(axis), length / 2);
  return gear(name, [rod(sub(at, h), add(at, h), r, 'pad'), rod(sub(at, scale(h, 1.12)), add(at, scale(h, 1.12)), 0.014, 'dark', { ghost: true })]);
};
/** 平たいパッド。normal は体に当たる面の向き、long は縦に長い方の向き。size = [幅, 縦, 厚み]。at は、当たる面の真ん中 */
export const pad = (at: Vec3, normal: Vec3, long: Vec3 = [0, 1, 0], size: Vec3 = [0.3, 0.3, PAD], name = 'パッド'): Gear & { face: Surface } => {
  const n = norm(normal);
  return { ...gear(name, [box(addScaled(at, n, -size[2] / 2), size, 'pad', qFrame([0, 0, 1], [0, 1, 0], n, long))]), face: { point: at, normal: n, along: norm(long), gear: name } };
};
/** マシンの動く腕: 回る軸 pivot から、通る点（曲がった腕なら途中の点も）を結ぶ棒。軸には短い円柱が付く */
export const lever = (points: readonly Vec3[], axis: Vec3 = [1, 0, 0], r = 0.02, name = 'マシンの腕'): Gear =>
  gear(name, [rod(addScaled(points[0]!, norm(axis), -0.035), addScaled(points[0]!, norm(axis), 0.035), 0.045, 'dark', { ghost: true }), ...bent(points, r, 'dark', { ghost: true })]);
/** マシンの握り（動く腕の先に付ける）。at は握りの中心、axis は握る棒の向き */
export const grip = (at: Vec3, axis: Vec3, length = 0.14, name = '握り'): Gear => { const h = scale(norm(axis), length / 2); return gear(name, [rod(sub(at, h), add(at, h), 0.016, 'steel', { hold: true })]); };
/** 足を置く板（レッグプレスなど）。at は板の表面の真ん中、up は板から体へ向かう方、toe はつま先の方。size = [幅, 縦] */
export const footPlate = (at: Vec3, up: Vec3, toe: Vec3, size: readonly [number, number] = [0.6, 0.45], name = '足の台'): Gear & { face: Surface } => {
  const n = norm(up), t = norm(toe);
  return { ...gear(name, [box(addScaled(at, n, -0.015), [size[0], 0.03, size[1]], 'dark', qFrame([0, 1, 0], [0, 0, 1], n, t))]), face: { point: at, normal: n, along: t, gear: name } };
};
/** 2本のレール（スレッドがすべる）。from → to を、左右 width だけ離して並べる */
export const rails = (from: Vec3, to: Vec3, width = 0.7, r = 0.02): Gear => { const h: Vec3 = [width / 2, 0, 0]; return gear('レール', [add(from, h), sub(from, h)].map((p, i) => rod(p, i ? sub(to, h) : add(to, h), r, 'steel', { ghost: true }))); };
/** 柱（太い角材）。from → to */
export const beam = (from: Vec3, to: Vec3, thick = 0.07, name = '柱'): Gear => {
  const d = sub(to, from), n = norm(d);
  return gear(name, [box(lerp(from, to, 0.5), [thick, dist(from, to), thick], 'dark', qFrame([0, 1, 0], [0, 0, 1], n, Math.abs(n[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1]), { ghost: true })]);
};
/** 重りの束（マシンの奥の箱）。at は床の上の真ん中 */
export const stack = (at: Vec3, height = 1.5): Gear => gear('重り', [
  ...[-0.13, 0.13].map(x => box([at[0] + x, height / 2, at[2]], [0.03, height, 0.05], 'dark', undefined, { ghost: true })),
  box([at[0], at[1] + 0.24, at[2]], [0.2, 0.44, 0.1], 'dark', undefined, { ghost: true }), box([at[0], height, at[2]], [0.32, 0.05, 0.08], 'dark', undefined, { ghost: true }),
]);

/** ケーブルの柱。pulley は滑車（ケーブルの出る所）。back は、滑車から見て柱のある方 */
export function cableTower(pulley: Vec3, back: Vec3 = [0, 0, 1], height = 2.25): Gear {
  const b = norm([back[0], 0, back[2]]), p = addScaled(pulley, b, 0.14), side = cross([0, 1, 0], b);
  return gear('ケーブルの柱', [
    box([p[0], height / 2, p[2]], [0.09, height, 0.07], 'dark', qFrame([0, 0, 1], [0, 1, 0], b, [0, 1, 0]), { ghost: true }),
    rod(addScaled(pulley, side, -0.014), addScaled(pulley, side, 0.014), 0.045, 'dark', { ghost: true }),
    rod(pulley, [p[0], pulley[1], p[2]], 0.016, 'dark', { ghost: true }),
    box([p[0], 0.03, p[2]], [0.5, 0.06, 0.4], 'dark', qFrame([0, 0, 1], [0, 1, 0], b, [0, 1, 0]), { ghost: true }),
  ]);
}
/** ラットプルダウンのマシン: 座面（heightは上の面）・太ももを押さえるパッド（thigh = パッドの下の面の高さと前後の位置）・上の滑車 */
export function latMachine(opt: { seat: number; thigh: { y: number; z: number }; pulley: Vec3; column?: number }): Gear & { seat: Surface } {
  const col = opt.column ?? opt.thigh.z + 0.42, [, py, pz] = opt.pulley, r = 0.055, ty = opt.thigh.y + r;
  return {
    ...gear('マシン', [
      box([0, opt.seat - PAD / 2, 0.02], [0.4, PAD, 0.36], 'pad'), rod([0, 0.03, 0.05], [0, opt.seat - PAD, 0.05], 0.03, 'dark'), box([0, 0.04, (col + 0.05) / 2], [0.08, 0.06, col], 'dark', undefined, { ghost: true }),
      ...mirrorParts([rod([0.05, ty, opt.thigh.z], [0.27, ty, opt.thigh.z], r, 'pad')]), rod([-0.29, ty, opt.thigh.z], [0.29, ty, opt.thigh.z], 0.014, 'dark', { ghost: true }),
      box([0, ty, (opt.thigh.z + col) / 2], [0.05, 0.05, col - opt.thigh.z], 'dark', undefined, { ghost: true }),
      box([0, (py + 0.1) / 2, col], [0.09, py + 0.1, 0.09], 'dark', undefined, { ghost: true }), box([0, py + 0.09, (pz + col) / 2], [0.07, 0.07, Math.abs(col - pz) + 0.12], 'dark', undefined, { ghost: true }),
      rod([-0.014, py, pz], [0.014, py, pz], 0.05, 'dark', { ghost: true }), box([0, 0.03, col], [0.55, 0.06, 0.3], 'dark', undefined, { ghost: true }),
    ]),
    seat: { point: [0, opt.seat, 0], normal: [0, 1, 0], along: [0, 0, 1], gear: 'マシン' },
  };
}

/** スミスマシンの、2本の柱（バーは、これに沿ってまっすぐ上下する）。z は前後の位置 */
export const smithRack = (z: number, height = 2.1): Gear => gear('スミスの柱', mirrorParts([
  rod([0.6, 0.03, z], [0.6, height, z], 0.016, 'steel', { ghost: true }), box([0.66, height / 2, z - 0.09], [0.06, height, 0.06], 'dark', undefined, { ghost: true }),
  box([0.63, 0.03, z], [0.1, 0.06, 0.75], 'dark', undefined, { ghost: true }), box([0.63, height, z - 0.05], [0.1, 0.06, 0.18], 'dark', undefined, { ghost: true }),
]).concat([box([0, height, z - 0.09], [1.3, 0.05, 0.05], 'dark', undefined, { ghost: true })]));
/** スミスマシンのバー。柱につながる金具つき。at は真ん中 */
export const smithBar = (at: Vec3): Gear => put(SMITH_BAR, at);
const SMITH_BAR = gear('スミスのバー', [
  rod([-0.7, 0, 0], [0.7, 0, 0], 0.014, 'steel', { hold: true }),
  ...mirrorParts([box([0.6, 0, 0], [0.05, 0.12, 0.06], 'dark'), rod([0.7, 0, 0], [1.0, 0, 0], 0.025, 'steel'), rod([0.72, 0, 0], [0.768, 0, 0], PLATE_R, 'plate')]),
]);

/** 懸垂の棒（柱つき）。height は棒の高さ、z は前後の位置 */
export const pullUpBar = (height = 2.3, z = 0): Gear => gear('懸垂の棒', [
  rod([-0.62, height, z], [0.62, height, z], 0.016, 'steel', { hold: true }),
  ...mirrorParts([box([0.65, height / 2, z], [0.07, height + 0.05, 0.07], 'dark', undefined, { ghost: true }), box([0.65, 0.03, z], [0.08, 0.06, 0.8], 'dark', undefined, { ghost: true })]),
]);
/** ディップの2本の棒。height は棒の高さ、width は棒どうしの間隔 */
export const dipBars = (height = 1.3, width = 0.56, z = 0): Gear => gear('ディップの棒', mirrorParts([
  rod([width / 2, height, z - 0.28], [width / 2, height, z + 0.28], 0.018, 'steel', { hold: true }),
  rod([width / 2 + 0.05, 0.03, z - 0.24], [width / 2, height, z - 0.24], 0.026, 'dark', { ghost: true }), rod([width / 2 + 0.05, 0.03, z + 0.24], [width / 2, height, z + 0.24], 0.026, 'dark', { ghost: true }),
  rod([width / 2 + 0.05, 0.028, z - 0.4], [width / 2 + 0.05, 0.028, z + 0.4], 0.028, 'dark', { ghost: true }),
]).concat([rod([-width / 2 - 0.05, 0.028, z - 0.4], [width / 2 + 0.05, 0.028, z - 0.4], 0.028, 'dark', { ghost: true })]));

// ---------- 当たりの計算（check.ts） ----------

/** 点から、部品の表面までの距離（中に入っていれば負） */
export function distanceTo(part: Part, p: Vec3): number {
  if (part.shape === 'rod') {
    const d = sub(part.to, part.from), l = len(d), n = scale(d, 1 / (l || 1)), v = sub(p, part.from);
    const h = v[0] * n[0] + v[1] * n[1] + v[2] * n[2], side = Math.sqrt(Math.max(0, v[0] ** 2 + v[1] ** 2 + v[2] ** 2 - h * h));
    const dr = side - part.r, dh = Math.max(-h, h - l);
    return dr <= 0 && dh <= 0 ? Math.max(dr, dh) : Math.hypot(Math.max(dr, 0), Math.max(dh, 0));
  }
  const q = part.q ?? IDENTITY, v = qRot([-q[0], -q[1], -q[2], q[3]], sub(p, part.at));
  const e = [Math.abs(v[0]) - part.size[0] / 2, Math.abs(v[1]) - part.size[1] / 2, Math.abs(v[2]) - part.size[2] / 2] as const, m = Math.max(...e);
  return m <= 0 ? m : Math.hypot(Math.max(e[0], 0), Math.max(e[1], 0), Math.max(e[2], 0));
}
