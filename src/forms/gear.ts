// 器具のデータ（three を読まない）。形は「棒（rod）」と「箱（box）」の組み合わせだけ。
// 1つの形を、描く（src/avatar/props.ts）のと、体との当たりを確かめる（check.ts）のとの両方に使う。
// 座標は W（床が y=0、体の左が＋x、前が＋z。単位 m）。寸法は本物に合わせる
import type { Quat, Vec3 } from './skeleton.ts';
import { add, addScaled, dist, dot, flip, len, lerp, norm, qAxis, qFlip, qFrame, qMul, qRot, scale, sub, DEG, IDENTITY } from './math.ts';

/** 見た目。steel = 明るい金属（握る所）、dark = 暗い金属（枠・重り）、plate = 丸い重り（veil を書かなくても、体の手前でガラスになる）、pad = クッション、cable = 細いひも */
export type Look = 'steel' | 'dark' | 'plate' | 'pad' | 'cable';

interface PartBase {
  look: Look;
  /** 握ってよい所（checkMove が、手が離れていないかを見る） */
  hold?: boolean;
  /** 枠・柱・つなぎの腕など。手に持つ器具との当たりを確かめず、体を支える物に数えず、カメラも入れない（体の中を通る・床に沈むのは見る。クッションだけは、体との当たりも見ない） */
  ghost?: boolean;
  /** 体の手前に来ると、体を隠すもの（背もたれ・足の板・重りの板・太い柱と枠）。その向きから見ると、みんないっしょに、向こうの見えるガラスになる。動く腕・レバー・握りには書かない（透かすと、体の中を通って見える）。
   * 'with' = ほかのものがガラスになるときに、いっしょになるだけ（それが体を隠すかどうかは、数えない） */
  veil?: boolean | 'with';
  /** 床に敷くもの。影を落とさない */
  flat?: boolean;
}
/** 棒・円柱・円板: 両端の真ん中と、半径。round = 両端を半球にする（折れ線のつなぎ目） */
export interface Rod extends PartBase { shape: 'rod'; from: Vec3; to: Vec3; r: number; round?: boolean }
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
/** GHOST = 手に持つ物や、体に当てる物のつなぎ（ケーブル・レバー・パッドの腕）。WIDE = マシンの柱と枠・重りの板 */
export const GHOST: Extra = { ghost: true };
const WIDE: Extra = { ghost: true, veil: true };
export const rod = (from: Vec3, to: Vec3, r: number, look: Look = 'dark', extra: Extra & { round?: boolean } = {}): Rod => ({ shape: 'rod', from, to, r, look, ...extra });
export const box = (at: Vec3, size: Vec3, look: Look = 'dark', q?: Quat, extra: Extra = {}): Box => ({ shape: 'box', at, size, look, ...(q ? { q } : {}), ...extra });
/** 折れ線の棒（EZバー・曲がった取っ手） */
export const bent = (points: readonly Vec3[], r: number, look: Look = 'steel', extra: Extra = {}): Rod[] =>
  points.slice(1).map((p, i) => rod(points[i]!, p, r, look, { ...extra, round: true }));
/** 角材（マシンの柱と枠。動く腕や、体に当てるパッドの支えにするときは、GHOST を渡す）。from → to、太さ thick */
export const strut = (from: Vec3, to: Vec3, thick = 0.06, extra: Extra = WIDE): Box => {
  const n = norm(sub(to, from));
  return box(lerp(from, to, 0.5), [thick, dist(from, to), thick], 'dark', qFrame([0, 1, 0], [0, 0, 1], n, Math.abs(n[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1]), extra);
};
/** 器具をまとめて、1つの名前にする */
export const gear = (name: string, parts: readonly Part[], at?: Vec3, q?: Quat): Gear => ({ name, parts, ...(at ? { at } : {}), ...(q ? { q } : {}) });
/** 置き場所を変える（形はそのまま） */
export const put = <G extends Gear>(g: G, at: Vec3, q: Quat = IDENTITY): G => ({ ...g, at, q });
/** 軸（点 pivot を通る向き axis）のまわりに deg 度回す。形はそのまま（マシンの動く腕） */
export function turned<G extends Gear>(g: G, pivot: Vec3, axis: Vec3, deg: number): G {
  const q = qAxis(axis, deg);
  return { ...g, at: add(pivot, qRot(q, sub(g.at ?? [0, 0, 0], pivot))), q: qMul(q, g.q ?? IDENTITY) };
}
/** 同じ寸法の形は、1つだけ作って使い回す（parts が同じなら、描く側は動かすだけで済む） */
const once = (key: string, make: () => readonly Part[]): readonly Part[] => { let p = MADE.get(key); if (!p) MADE.set(key, p = make()); return p; };
const MADE = new Map<string, readonly Part[]>();
/** 置いたあとの、部品の実際の位置 */
export function placed(g: Gear): Part[] {
  if (!g.at && !g.q) return [...g.parts];
  const q = g.q ?? IDENTITY, at = g.at ?? [0, 0, 0] as Vec3, move = (p: Vec3): Vec3 => add(at, qRot(q, p));
  return g.parts.map(p => (p.shape === 'rod' ? { ...p, from: move(p.from), to: move(p.to) } : { ...p, at: move(p.at), q: p.q ? qMul(q, p.q) : q }));
}
const flipPart = (p: Part): Part => (p.shape === 'rod' ? { ...p, from: flip(p.from), to: flip(p.to) } : { ...p, at: flip(p.at), ...(p.q ? { q: qFlip(p.q) } : {}) });
/** 左右対称の部品を、左の分から作る */
export const mirrorParts = (parts: readonly Part[]): Part[] => [...parts, ...parts.map(flipPart)];
/** 左の器具から、右の器具を作る（マシンの右の腕） */
export const mirrored = (g: Gear): Gear => gear(g.name, g.parts.map(flipPart), g.at && flip(g.at), g.q && qFlip(g.q));
/** いくつかの器具を、いっしょに動く1つの器具にする（腕と、その先の握り・パッド） */
export const joined = (name: string, ...gears: readonly Gear[]): Gear => gear(name, gears.flatMap(placed));

// ---------- 手に持つもの ----------

/** 重り（丸い板）の半径。45cm の板は 0.225。床に置いたバーの高さも、これになる */
export const PLATE_R = 0.225;

/** バーベル。長さ 2.2m・太さ 28mm・握れる所 1.31m、重りは直径 45cm。真ん中が at に来る（棒は左右に長い）。pad = 真ん中に、腰に当てるやわらかい筒（ヒップスラスト） */
export function barbell(at: Vec3 = [0, 0, 0], opt: { plate?: number; pad?: boolean; name?: string } = {}): Gear {
  const plate = opt.plate ?? PLATE_R;
  return gear(opt.name ?? 'バーベル', once(`バーベル${plate}${!!opt.pad}`, () => [
    rod([-0.655, 0, 0], [0.655, 0, 0], 0.014, 'steel', { hold: true }),
    ...(opt.pad ? [rod([-0.2, 0, 0], [0.2, 0, 0], BAR_PAD_R, 'pad')] : []),
    ...mirrorParts([
      rod([0.655, 0, 0], [0.685, 0, 0], 0.036, 'dark'), rod([0.685, 0, 0], [1.1, 0, 0], 0.025, 'steel'),
      ...(plate ? [rod([0.687, 0, 0], [0.735, 0, 0], plate, 'plate'), rod([0.737, 0, 0], [0.77, 0, 0], 0.037, 'dark')] : []),
    ]),
  ]), at);
}
/** 腰に当てる筒の半径（barbell の pad） */
export const BAR_PAD_R = 0.045;

/**
 * EZバー（長さ 1.2m）。握る所は、外へ行くほど上がる。立って下から握る（カール）と、手が少し内を向く。
 * 握る所の真ん中: 広い方 EZ_GRIP.wide・狭い方 EZ_GRIP.narrow（x・y は、バーの真ん中から）。親指の向きは EZ_GRIP.*.thumb（下から握るとき）
 */
export function ezBar(at: Vec3 = [0, 0, 0], q: Quat = IDENTITY): Gear { return put(EZ, at, q); }
const EZ_POINTS: readonly Vec3[] = [[0, 0.012, 0], [0.045, 0.012, 0], [0.09, -0.012, 0], [0.205, 0.03, 0], [0.26, 0, 0], [0.4, 0, 0]];
const EZ = gear('EZバー', mirrorParts([
  ...bent(EZ_POINTS, 0.0135, 'steel', { hold: true }),
  rod([0.4, 0, 0], [0.42, 0, 0], 0.03, 'dark'), rod([0.42, 0, 0], [0.6, 0, 0], 0.025, 'steel'),
  rod([0.422, 0, 0], [0.46, 0, 0], 0.115, 'plate'), rod([0.462, 0, 0], [0.485, 0, 0], 0.036, 'dark'),
]));
export const EZ_GRIP = {
  /** 外側の斜めの所（手の間隔 約 33cm） */
  wide: { x: 0.165, y: 0.0154, thumb: norm([0.115, 0.042, 0]) },
  /** 内側の斜めの所（手の間隔 約 25cm） */
  narrow: { x: 0.125, y: 0.0008, thumb: norm([0.115, 0.042, 0]) },
} as const;

/** ダンベル（1つ 10kg くらい）。at は握りの中心、axis は握る棒の向き */
export function dumbbell(at: Vec3 = [0, 0, 0], axis: Vec3 = [1, 0, 0], name = 'ダンベル'): Gear {
  return { ...DUMBBELL, name, at, q: along([1, 0, 0], axis) };
}
const DUMBBELL = gear('ダンベル', [
  rod([-0.066, 0, 0], [0.066, 0, 0], 0.015, 'steel', { hold: true }),
  ...mirrorParts([rod([0.064, 0, 0], [0.076, 0, 0], 0.028, 'steel'), rod([0.074, 0, 0], [0.138, 0, 0], 0.066, 'dark'), rod([0.136, 0, 0], [0.144, 0, 0], 0.04, 'steel')]),
]);

/** ケーブルの先に付ける、まっすぐな短いバー（トライセプスプレスダウンなど。長さ 0.5m） */
export const cableBar = (at: Vec3, length = 0.5): Gear => gear('ケーブルのバー', once(`ケーブルのバー${length}`, () => [
  rod([-length / 2, 0, 0], [length / 2, 0, 0], 0.014, 'steel', { hold: true }), ...eye([0, 0.012, 0], [0, 0.05, 0]),
  ...mirrorParts([rod([length / 2 - 0.012, 0, 0], [length / 2 + 0.006, 0, 0], 0.02, 'dark')]),
]), at);
/** ラットプルダウンの長いバー（長さ 1.2m。両端が下に曲がる）。at は真ん中 */
export const latBar = (at: Vec3): Gear => put(LAT_BAR, at);
/** ケーブルの先の金具（輪と留め具） */
function eye(from: Vec3, to: Vec3): Rod[] { return [rod(from, to, 0.008, 'dark', GHOST), rod(lerp(from, to, 0.55), to, 0.014, 'steel', GHOST)]; }
const LAT_BAR = gear('ラットバー', [
  ...bent([[-0.6, -0.055, 0], [-0.46, 0, 0], [0.46, 0, 0], [0.6, -0.055, 0]], 0.014, 'steel', { hold: true }),
  ...mirrorParts([rod([0.59, -0.051, 0], [0.607, -0.0578, 0], 0.02, 'dark')]), ...eye([0, 0.012, 0], [0, 0.06, 0]),
]);
/** 縦に平行に握る、狭い取っ手（シーテッドロウなど）。at は両手の真ん中、pull はケーブルの方。両手の間隔は width */
export const closeGrip = (at: Vec3, pull: Vec3 = [0, 0, 1], width = 0.13): Gear => gear('取っ手', once(`取っ手${width}`, () => {
  const w = width / 2;
  return [
    ...mirrorParts([rod([w, -0.058, 0], [w, 0.058, 0], 0.0145, 'steel', { hold: true }), ...bent([[w, 0.062, 0], [w, 0.066, 0.02], [0.012, 0.012, 0.125]], 0.007, 'dark', GHOST), ...bent([[w, -0.062, 0], [w, -0.066, 0.02], [0.012, -0.012, 0.125]], 0.007, 'dark', GHOST)]),
    ...eye([0, 0, 0.118], [0, 0, 0.165]),
  ];
}), at, qFrame([0, 0, 1], [0, 1, 0], pull, [0, 1, 0]));
/** 片手の取っ手。at は握りの中心、thumb は握る棒の向き、pull はケーブルの方 */
export const handle = (at: Vec3, thumb: Vec3, pull: Vec3, name = '取っ手'): Gear => ({ ...HANDLE, name, at, q: qFrame([1, 0, 0], [0, 0, 1], thumb, pull) });
const HANDLE = gear('取っ手', [
  rod([-0.058, 0, 0], [0.058, 0, 0], 0.0155, 'steel', { hold: true }),
  ...mirrorParts([rod([0.057, 0, 0], [0.066, 0, 0], 0.02, 'dark'), ...bent([[0.062, 0, 0.004], [0.06, 0, 0.03], [0.008, 0, 0.125]], 0.0055, 'dark', GHOST)]), ...eye([0, 0, 0.118], [0, 0, 0.165]),
]);
/** ロープを握る手: 握りの中心と、親指の向き */
interface RopeHand { readonly grip: Vec3; readonly thumb: Vec3 }
/** ロープが手に入る所（小指の側の、こぶしの端） */
const ropeIn = ({ grip: h, thumb }: RopeHand): Vec3 => addScaled(h, norm(thumb), -0.05);
/** ロープの結び目: 滑車から手までが、横から見て1本のまっすぐな線になる所。両手（左右対称。left = 左手）が開くほど、手に近づく。length は、ひもの長さ */
export function ropeKnot(pulley: Vec3, left: RopeHand, length = 0.34): Vec3 {
  const [x, y, z] = ropeIn(left), mid: Vec3 = [0, y, z];
  return addScaled(mid, norm(sub(pulley, mid)), Math.sqrt(length ** 2 - x ** 2));
}
/**
 * ロープ（フェイスプル・プレスダウン）。knot はケーブルとつながる所（ropeKnot）、hands は両手の握りと親指の向き（解いた手 rig.arm を、そのまま渡せる）。
 * ひもは、小指の側から手に入り、親指の側に端の玉が出る。引っぱられているので、結び目から手までまっすぐで、手のすぐ前だけで握りの向きに曲がる
 */
export function rope(knot: Vec3, hands: Readonly<Record<'L' | 'R', RopeHand>>): Gear {
  const strand = (hand: RopeHand): Part[] => {
    // turn = 曲がる角。結び目が親指の側にあるときは、小指に食い込まないように、こぶしの端より外で曲げる
    const t = norm(hand.thumb), from = ropeIn(hand), to = addScaled(hand.grip, t, 0.055), rise = dot(norm(sub(knot, from)), t);
    const turn = addScaled(from, t, -0.01 - 0.045 * Math.max(0, rise)), start = addScaled(turn, norm(sub(knot, turn)), 0.02), mid = lerp(lerp(start, turn, 0.5), lerp(turn, from, 0.5), 0.5);
    return [...bent([knot, start, mid, from], 0.0135, 'dark'), rod(from, to, 0.0145, 'dark', { hold: true }), rod(addScaled(to, t, -0.004), addScaled(to, t, 0.03), 0.025, 'dark')];
  };
  return gear('ロープ', [rod(addScaled(knot, [0, 1, 0], -0.012), addScaled(knot, [0, 1, 0], 0.012), 0.014, 'steel', GHOST), ...strand(hands.L), ...strand(hands.R)]);
}
/** ケーブル（細いひも） */
export const cable = (from: Vec3, to: Vec3): Gear => gear('ケーブル', [rod(from, to, 0.0035, 'cable', GHOST)]);

/** 腹筋のローラー。at は輪の真ん中（床の上なら y = WHEEL_R） */
export const WHEEL_R = 0.095;
export const abWheel = (at: Vec3): Gear => put(AB_WHEEL, at);
const AB_WHEEL = gear('ローラー', [
  rod([-0.024, 0, 0], [0.024, 0, 0], WHEEL_R, 'dark'), ...mirrorParts([rod([0.022, 0, 0], [0.028, 0, 0], 0.062, 'steel'), rod([0.026, 0, 0], [0.04, 0, 0], 0.024, 'dark'), rod([0.166, 0, 0], [0.174, 0, 0], 0.019, 'dark')]),
  rod([-0.17, 0, 0], [0.17, 0, 0], 0.014, 'steel', { hold: true }),
]);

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
  /** 座面の、前を上げる角度（省くと、背もたれが斜めのときだけ 4） */
  tilt?: number;
  /** 座面（平らなベンチでは台の上）の高さ。省くと、平ら 0.43・背もたれつき 0.41（足の裏が床に付く高さ） */
  height?: number;
  /** クッションの幅 */
  width?: number;
  /** 背もたれの長さ */
  length?: number;
  /** 座面の奥行き */
  depth?: number;
  /** 前後の位置（お尻の真ん中あたり。crossBench では、台の真ん中） */
  z?: number;
  name?: string;
  /** 脚（床まで）を描かない（マシンの一部にするとき） */
  bare?: boolean;
}
const PAD = 0.07, BOARD = 0.014;
/** クッション: やわらかい面と、その下の薄い板。at は面の真ん中、q で向きを決める（面の向き = y） */
const cushion = (at: Vec3, w: number, l: number, q: Quat = IDENTITY, thick = PAD): Part[] =>
  [box(add(at, qRot(q, [0, -thick / 2, 0])), [w, thick, l], 'pad', q), box(add(at, qRot(q, [0, -thick - BOARD / 2 + 0.004, 0])), [w - 0.03, BOARD, l - 0.03], 'dark', q)];
/** ベンチ・椅子。頭は −z の側、足は ＋z の側（座ると ＋z を向く） */
export function bench(opt: BenchOptions = {}): Bench {
  const back = opt.back ?? 0, flat = back < 5, z = opt.z ?? 0, w = opt.width ?? 0.3, name = opt.name ?? 'ベンチ';
  const height = opt.height ?? (flat ? 0.43 : 0.41), tilt = opt.tilt ?? (flat || back > 75 ? 0 : 4), length = opt.length ?? (flat ? 1.22 : 0.82), depth = opt.depth ?? 0.34;
  const key = `ベンチ${[back, tilt, height, w, length, depth, z, !!opt.bare]}`, foot = (at: number, width: number): Part => strut([-width / 2, 0.03, at], [width / 2, 0.03, at], 0.06, {});
  if (flat) {
    const mid = z + 0.28 - length / 2, front = mid + length / 2 - 0.2, rear = mid - length / 2 + 0.18, under = height - PAD - BOARD;
    const s: Surface = { point: [0, height, z], normal: [0, 1, 0], along: [0, 0, -1], gear: name };
    return {
      ...gear(name, once(key, () => [
        ...cushion([0, height, mid], w, length),
        ...(opt.bare ? [] : [strut([0, under - 0.02, rear - 0.05], [0, under - 0.02, front + 0.05], 0.06, {}), strut([0, 0.03, front], [0, under - 0.02, front], 0.06, {}), strut([0, 0.03, rear], [0, under - 0.02, rear], 0.06, {}), foot(front, 0.36), foot(rear, 0.52)]),
      ])),
      back: s, seat: { ...s, along: [0, 0, 1] },
    };
  }
  // 背もたれと座面が合わさる角（お尻の後ろ）
  const hinge: Vec3 = [0, height, z - 0.12];
  const up: Vec3 = [0, Math.sin(back * DEG), -Math.cos(back * DEG)], nb: Vec3 = [0, Math.cos(back * DEG), Math.sin(back * DEG)];
  const fw: Vec3 = [0, Math.sin(tilt * DEG), Math.cos(tilt * DEG)], ns: Vec3 = [0, Math.cos(tilt * DEG), -Math.sin(tilt * DEG)];
  return {
    ...gear(name, once(key, () => {
      // 寝かせたベンチでは、お尻が角のすぐ上に来る。合わせ目のすき間の上に座らないように、座面を後ろへのばし、背もたれは少し上から始める
      const low = back < 60 && !opt.bare, seatFrom = low ? -0.045 : 0.02, seatTo = depth + 0.02, backFrom = low ? 0.055 : 0.03;
      // 背もたれは、後ろへ回して体の手前に来たら、ガラスになる（ならないと、背中も、背中の光も見えない）
      const parts = [...cushion(addScaled(hinge, up, length / 2 + backFrom), w, length, qAxis([1, 0, 0], back)).map(p => ({ ...p, veil: true })), ...cushion(addScaled(hinge, fw, (seatFrom + seatTo) / 2), w + 0.04, seatTo - seatFrom, qAxis([1, 0, 0], -tilt))];
      if (opt.bare) return parts;
      // 座面の前を上げたベンチは、座面の裏に沿って骨を通す（まっすぐ渡すと、座面の中を通る）
      const under = (s: number, d: number): Vec3 => addScaled(addScaled(hinge, fw, s), ns, -PAD - BOARD - d), knee: Vec3 = low ? under(0.18, 0.02) : [0, height - PAD - 0.06, z + 0.06], rest = addScaled(addScaled(hinge, up, length * 0.52), nb, -PAD - BOARD - 0.03), rear: Vec3 = [0, 0.03, Math.min(rest[2], hinge[2] - 0.35)], front: Vec3 = [0, 0.03, z + 0.1]; // 前の床の棒は、手前に引いた足のかかとより後ろ
      return [...parts, strut(front, [0, 0.03, rear[2] - 0.02], 0.06, {}), strut(front, knee, 0.06, {}), ...(low ? [strut(knee, under(-0.04, 0.02), 0.05, { veil: 'with' }), strut(under(-0.03, 0.02), addScaled(rest, up, -0.24), 0.05, { veil: 'with' })] : [strut(knee, addScaled(addScaled(hinge, up, 0.06), nb, -PAD - 0.04), 0.05, { veil: 'with' })]), strut(rear, rest, 0.05, { veil: true }), strut(addScaled(rest, up, -0.26), addScaled(rest, up, 0.2), 0.045, { veil: true }), foot(front[2], 0.32), foot(rear[2], 0.52)];
    })),
    back: { point: hinge, normal: nb, along: up, gear: name }, seat: { point: hinge, normal: ns, along: fw, gear: name },
  };
}
/** 横向きに置いた平らなベンチ（ヒップスラストの背中・ブルガリアンスクワットの後ろ足）。top は上の面の真ん中、edge は体の側（＋z）の、上の角 */
export function crossBench(opt: Pick<BenchOptions, 'height' | 'width' | 'length' | 'z' | 'name'> = {}): Gear & { top: Surface; edge: Vec3 } {
  const { height = 0.43, width = 0.3, length = 1.22, z = 0, name = 'ベンチ' } = opt, { parts } = bench({ height, width, length, z: length / 2 - 0.28 });
  return { ...gear(name, parts, [0, 0, z], qAxis([0, 1, 0], 90)), top: { point: [0, height, z], normal: [0, 1, 0], along: [0, 0, 1], gear: name }, edge: [0, height, z + width / 2] };
}

/** 台（踏み台・ボックス）。at は上の面の真ん中 */
export const step = (at: Vec3, size: readonly [number, number] = [0.6, 0.35], name = '台'): Gear & { top: Surface } => ({
  ...gear(name, once(`台${[at[1], size]}`, () => [box([0, (at[1] - 0.012) / 2, 0], [size[0], at[1] - 0.012, size[1]], 'dark'), box([0, at[1] - 0.012, 0], [size[0] - 0.02, 0.024, size[1] - 0.02], 'pad')]), [at[0], 0, at[2]]),
  top: { point: at, normal: [0, 1, 0], along: [0, 0, 1], gear: name },
});
/** カーフレイズの台: つま先を乗せる台と、手を添える棒（台の前）。edge = 台の後ろの角の z（かかとは、その後ろに出る） */
export const calfBlock = (height = 0.12, rail = 1.12, edge = 0): Gear & { top: Surface; rail: Vec3 } => ({
  ...gear('カーフレイズの台', once(`カーフレイズの台${[height, rail]}`, () => [
    box([0, height / 2, 0.16], [0.62, height, 0.32], 'dark'), box([0, height - 0.004, 0.09], [0.58, 0.012, 0.16], 'pad'), rod([-0.3, rail, 0.42], [0.3, rail, 0.42], 0.018, 'steel', { hold: true }),
    ...mirrorParts([strut([0.31, 0.03, 0.42], [0.31, rail + 0.03, 0.42], 0.05), strut([0.31, 0.03, 0.02], [0.31, 0.03, 0.62], 0.05)]), strut([-0.31, 0.03, 0.6], [0.31, 0.03, 0.6], 0.05),
  ]), [0, 0, edge]), top: { point: [0, height, edge + 0.16], normal: [0, 1, 0], along: [0, 0, 1], gear: 'カーフレイズの台' }, rail: [0, rail, edge + 0.42],
});
/** 床に敷くマット（4つに折れる、厚さ 1.5cm のもの）。上の面を床（y=0）にそろえる: 体も影も、マットの上に乗って見える */
export const mat = (z = 0, length = 1.9): Gear => gear('マット', once(`マット${length}`, () =>
  [-1.5, -0.5, 0.5, 1.5].map(i => box([0, -0.008, (i * length) / 4], [0.7, 0.015, length / 4 - 0.004], 'pad', undefined, { ghost: true, flat: true }))), [0, 0, z]);

// ---------- マシンの部品（寸法を変えて組み合わせる。組み立てたマシンは machines.ts） ----------

/** 向き a を axis に向ける回転（まわりの向きは、上がなるべく上に来るように） */
const along = (a: Vec3, axis: Vec3): Quat => qFrame(a, Math.abs(a[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], axis, Math.abs(axis[1]) > 0.9 * len(axis) ? [0, 0, 1] : [0, 1, 0]);
/** 丸いパッド（すね・太もも・足首・ひじに当てる）。at は真ん中、axis は長い方の向き */
export const roller = (at: Vec3, axis: Vec3 = [1, 0, 0], length = 0.4, r = 0.055, name = 'パッド'): Gear => gear(name, once(`丸いパッド${[length, r]}`, () => [
  rod([-length / 2, 0, 0], [length / 2, 0, 0], r, 'pad'), rod([-length / 2 - 0.022, 0, 0], [length / 2 + 0.022, 0, 0], 0.016, 'steel', { ghost: true }),
]), at, along([1, 0, 0], axis));
/** 平たいパッド。normal は体に当たる面の向き、long は縦に長い方の向き。size = [幅, 縦, 厚み]。at は、当たる面の真ん中 */
export const pad = (at: Vec3, normal: Vec3, long: Vec3 = [0, 1, 0], size: Vec3 = [0.3, 0.3, PAD], name = 'パッド'): Gear & { face: Surface } => ({
  ...gear(name, once(`平たいパッド${size}`, () => cushion([0, 0, 0], size[0], size[1], IDENTITY, size[2])), at, qFrame([0, 1, 0], [0, 0, 1], normal, long)), face: { point: at, normal: norm(normal), along: norm(long), gear: name },
});
/** マシンの動く腕: 回る軸 pivot から、通る点（曲がった腕なら途中の点も）を結ぶ棒。軸には短い円柱が付く。回すときは turned を使う */
export const lever = (points: readonly Vec3[], axis: Vec3 = [1, 0, 0], r = 0.022, name = 'マシンの腕'): Gear =>
  gear(name, [rod(addScaled(points[0]!, norm(axis), -0.03), addScaled(points[0]!, norm(axis), 0.03), 0.05, 'dark', { ghost: true }), rod(addScaled(points[0]!, norm(axis), -0.036), addScaled(points[0]!, norm(axis), 0.036), 0.02, 'steel', { ghost: true }), ...bent(points, r, 'dark', GHOST)]);
/** マシンの握り（動く腕の先に付ける）。at は握りの中心、axis は握る棒の向き */
export const grip = (at: Vec3, axis: Vec3, length = 0.14, name = '握り'): Gear => gear(name, once(`握り${length}`, () => [
  rod([-length / 2, 0, 0], [length / 2, 0, 0], 0.016, 'steel', { hold: true }), ...mirrorParts([rod([length / 2 - 0.004, 0, 0], [length / 2 + 0.008, 0, 0], 0.021, 'dark')]),
]), at, along([1, 0, 0], axis));
/** 足を置く板（レッグプレスなど）。at は板の表面の真ん中、up は板から体へ向かう方、toe はつま先の方。size = [幅, 縦] */
export const footPlate = (at: Vec3, up: Vec3, toe: Vec3, size: readonly [number, number] = [0.6, 0.45], name = '足の台'): Gear & { face: Surface } => ({
  ...gear(name, once(`足の台${size}`, () => [
    box([0, -0.015, 0], [size[0], 0.03, size[1]], 'dark', undefined, { veil: true }),
    ...[-2, -1, 0, 1, 2].map(i => box([0, 0, i * size[1] * 0.18], [size[0] - 0.07, 0.004, 0.014], 'dark', undefined, WIDE)), // すべり止めの筋
  ]), at, qFrame([0, 1, 0], [0, 0, 1], up, toe)), face: { point: at, normal: norm(up), along: norm(toe), gear: name },
});
/** 2本のレール（スレッドがすべる）。from → to を、左右 width だけ離して並べる */
export const rails = (from: Vec3, to: Vec3, width = 0.7, r = 0.02): Gear => { const h: Vec3 = [width / 2, 0, 0]; return gear('レール', [add(from, h), sub(from, h)].map((p, i) => rod(p, i ? sub(to, h) : add(to, h), r, 'steel', { ghost: true }))); };
/** 柱（太い角材）。from → to */
export const beam = (from: Vec3, to: Vec3, thick = 0.07, name = '柱'): Gear => gear(name, [strut(from, to, thick)]);
/** 重りの束の、枠と、残る板。at は床の上の真ん中（板は左右に長い）。持ち上がる分は weight で描く */
export const stack = (at: Vec3, height = 1.5, q: Quat = IDENTITY): Gear => gear('重り', once(`重り${height}`, () => [
  ...mirrorParts([strut([0.17, 0, 0], [0.17, height, 0], 0.045), rod([0.075, 0.05, 0], [0.075, height, 0], 0.008, 'steel', WIDE)]),
  box([0, height, 0], [0.4, 0.05, 0.09], 'dark', undefined, WIDE), box([0, 0.03, 0], [0.4, 0.06, 0.2], 'dark', undefined, WIDE), ...slabs(0.075, 7),
]), at, q);
/** 始めの姿勢で、持ち上がる板が、残る板から浮いている高さ。下に着くと力が抜けるので、少し浮かせた所から始める */
const FLOAT = 0.035;
/** 重りの束の、持ち上がる板。lift は、始めの姿勢から持ち上がった高さ（m）。0 でも、下には着いていない */
export const weight = (at: Vec3, lift: number, q: Quat = IDENTITY): Gear => gear('持ち上がる重り', WEIGHT, [at[0], at[1] + FLOAT + lift, at[2]], q);
const slabs = (y: number, n: number): Part[] => Array.from({ length: n }, (_, i) => box([0, y + 0.016 + i * 0.034, 0], [0.27, 0.03, 0.12], 'dark', undefined, WIDE));
const WEIGHT = [...slabs(0.075 + 7 * 0.034, 4), rod([0, 0.45, 0], [0, 0.6, 0], 0.01, 'steel', WIDE)];

/** ケーブルの柱。pulley は滑車（ケーブルの出る所）。back は、滑車から見て柱のある方 */
export function cableTower(pulley: Vec3, back: Vec3 = [0, 0, 1], height = 2.25): Gear {
  const b = norm([back[0], 0, back[2]]);
  return gear('ケーブルの柱', once(`ケーブルの柱${[pulley[1], height]}`, () => [
    ...mirrorParts([strut([0.1, 0.04, 0.17], [0.1, height, 0.17], 0.05), rod([0.018, pulley[1] - 0.03, 0.02], [0.018, pulley[1] + 0.03, 0.17], 0.01, 'dark', WIDE)]),
    ...wheel(pulley[1]), box([0, pulley[1], 0.14], [0.26, 0.16, 0.05], 'dark', undefined, WIDE),
    box([0, height, 0.26], [0.3, 0.06, 0.3], 'dark', undefined, WIDE), box([0, 0.03, 0.26], [0.62, 0.06, 0.5], 'dark', undefined, WIDE),
  ]), [pulley[0], 0, pulley[2]], qFrame([0, 0, 1], [0, 1, 0], b, [0, 1, 0]));
}
/** 滑車の輪（みぞの付いた円板）。軸だけは ghost にしない: カメラが、ケーブルの出どころまで入れる（体の外 25cm まで。それより高い滑車は、画面の題の下に隠れて、ケーブルが空中で消えて見える）。柱がガラスになる向きでは、いっしょにガラスになる（黒いままだと、正面から見たロウで、股に重なる） */
const wheel = (y: number, z = 0): Rod[] => [rod([-0.006, y, z], [0.006, y, z], 0.042, 'dark', WIDE), ...mirrorParts([rod([0.006, y, z], [0.012, y, z], 0.05, 'dark', WIDE)]) as Rod[], rod([-0.02, y, z], [0.02, y, z], 0.012, 'steel', { veil: true })];
/** ラットプルダウンのマシン: 座面（seat = 上の面の高さ）・太ももを押さえるパッド（thigh = パッドの下の面の高さと、前後の位置）・上の滑車（pulley）・重りの束。持ち上がる重りは weight(stack, 高さ) で足す */
export function latMachine(opt: { seat: number; thigh: { y: number; z: number }; pulley: Vec3; column?: number }): Gear & { seat: Surface; stack: Vec3 } {
  const col = opt.column ?? opt.thigh.z + 0.42, [, py, pz] = opt.pulley, r = 0.055, ty = opt.thigh.y + r, top = py + 0.12, behind: Vec3 = [0, 0, col + 0.17];
  return {
    ...gear('マシン', once(`マシン${[opt.seat, opt.thigh.y, opt.thigh.z, opt.pulley, col]}`, () => [
      ...cushion([0, opt.seat, 0.02], 0.4, 0.36), strut([0, 0.05, 0.05], [0, opt.seat - PAD - BOARD, 0.05], 0.06, {}), strut([0, 0.03, -0.1], [0, 0.03, col], 0.06),
      ...mirrorParts([rod([0.05, ty, opt.thigh.z], [0.27, ty, opt.thigh.z], r, 'pad')]), rod([-0.29, ty, opt.thigh.z], [0.29, ty, opt.thigh.z], 0.016, 'steel', { ghost: true }),
      strut([0, ty, opt.thigh.z], [0, ty, col], 0.05), strut([0, 0.03, col], [0, top, col], 0.07), strut([0, top, pz - 0.08], [0, top, behind[2] + 0.04], 0.07),
      ...placed(stack(behind, top)), ...mirrorParts([rod([0.018, py, pz], [0.018, py + 0.1, pz], 0.009, 'dark', WIDE)]), ...wheel(py, pz), strut([-0.24, 0.03, -0.1], [0.24, 0.03, -0.1], 0.06),
    ])),
    seat: { point: [0, opt.seat, 0], normal: [0, 1, 0], along: [0, 0, 1], gear: 'マシン' }, stack: behind,
  };
}

/**
 * スミスマシンの、2本の柱（バーは、これに沿ってまっすぐ上下する）。z は前後の位置、top はバーの始めの高さ、low はいちばん低い高さ。
 * フックを掛けるピンが top のすぐ後ろに来て、バーを下で止めるセーフティが low のすぐ下に付く
 */
export const smithRack = (z: number, { top, low }: { top: number; low: number }, height = 2.15): Gear => gear('スミスの柱', once(`スミスの柱${[top, low, height]}`, () => [...mirrorParts([
  rod([SMITH_X, 0.05, 0], [SMITH_X, height, 0], 0.016, 'steel', WIDE), strut([SMITH_X, 0.05, -0.11], [SMITH_X, height, -0.11], 0.06),
  ...[-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map(i => top + 0.015 + i * 0.2).filter(y => y > 0.35 && y < height - 0.12).map(y => rod([SMITH_X - 0.025, y, -0.11], [SMITH_X - 0.075, y, -0.11], 0.011, 'steel', WIDE)), // フックを掛けるピン
  box([SMITH_X, low - 0.0985, -0.02], [0.085, 0.045, 0.16], 'dark', undefined, WIDE), box([SMITH_X, low - 0.07, 0.005], [0.075, 0.014, 0.09], 'pad', undefined, WIDE), // セーフティ（受けと、上のゴム）
  strut([SMITH_X, 0.03, -0.7], [SMITH_X, 0.03, 0.55], 0.06), box([SMITH_X, height, -0.055], [0.07, 0.06, 0.2], 'dark', undefined, WIDE),
]), strut([-SMITH_X, height, -0.11], [SMITH_X, height, -0.11], 0.06), strut([-SMITH_X, 0.03, -0.67], [SMITH_X, 0.03, -0.67], 0.06)]), [0, 0, z]); // 後ろの床の棒は、立てた背もたれのベンチの後ろ脚より後ろ
const SMITH_X = 0.62;
/** スミスマシンのバー（長さ 2.1m）。柱に沿ってすべる金具と、柱のピンに掛けるフックつき（フックは、手首で回して外した形）。at は真ん中 */
export const smithBar = (at: Vec3): Gear => put(SMITH_BAR, at);
const SMITH_BAR = gear('スミスのバー', [
  rod([-0.58, 0, 0], [0.58, 0, 0], 0.014, 'steel', { hold: true }),
  ...mirrorParts([...bent([[SMITH_X - 0.05, 0.01, -0.006], [SMITH_X - 0.05, 0.05, -0.034], [SMITH_X - 0.05, 0.054, -0.064], [SMITH_X - 0.05, 0.032, -0.082]], 0.008, 'steel', GHOST), rod([SMITH_X, -0.06, 0], [SMITH_X, 0.06, 0], 0.03, 'dark'), rod([0.58, 0, 0], [0.69, 0, 0], 0.02, 'steel'), rod([0.69, 0, 0], [0.705, 0, 0], 0.036, 'dark'), rod([0.705, 0, 0], [1.05, 0, 0], 0.025, 'steel'), rod([0.707, 0, 0], [0.755, 0, 0], PLATE_R, 'plate')]),
]);

/** 懸垂の棒（柱つき）。height は棒の高さ、z は前後の位置 */
export const pullUpBar = (height = 2.3, z = 0): Gear => gear('懸垂の棒', once(`懸垂の棒${height}`, () => [
  rod([-0.62, height, 0], [0.62, height, 0], 0.016, 'steel', { hold: true }), strut([-0.65, 0.03, -0.42], [0.65, 0.03, -0.42], 0.06),
  ...mirrorParts([strut([0.65, 0.03, 0], [0.65, height + 0.04, 0], 0.07), strut([0.65, 0.03, -0.45], [0.65, 0.03, 0.45], 0.07), strut([0.65, 0.42, 0], [0.65, 0.05, 0.36], 0.05), strut([0.65, 0.42, 0], [0.65, 0.05, -0.36], 0.05), rod([0.585, height, 0], [0.62, height, 0], 0.03, 'dark')]),
]), [0, 0, z]);
/** ディップの2本の棒。height は棒の高さ、width は棒どうしの間隔 */
export const dipBars = (height = 1.3, width = 0.56, z = 0): Gear => gear('ディップの棒', once(`ディップの棒${[height, width]}`, () => {
  const x = width / 2, o = x + 0.08, post = (at: number): Part => strut([o, 0.03, at], [o, height - 0.1, at], 0.06, GHOST);
  return [...mirrorParts([
    ...bent([[o, height - 0.1, -0.3], [x, height, -0.24], [x, height, 0.3]], 0.018, 'steel', { hold: true }), rod([x, height, 0.295], [x, height, 0.312], 0.024, 'dark'),
    post(-0.3), strut([o, 0.03, -0.42], [o, 0.03, 0.45], 0.06, GHOST), strut([o, 0.5, -0.3], [o, 0.05, 0.2], 0.045, GHOST), strut([o, height - 0.32, -0.3], [x, height - 0.025, -0.12], 0.035, GHOST),
  ]), strut([-o, 0.03, -0.36], [o, 0.03, -0.36], 0.06, GHOST)]; // 左右をつなぐのは床の棒だけ（柱の間に横棒を渡すと、曲げたすねに当たる）
}), [0, 0, z]);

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
