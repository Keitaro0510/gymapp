// 種目の動きを書くための部品（three を読まない）。使い方は README.md。
// 動き = 進み具合 u（0 = 始めの姿勢、1 = 終わりの姿勢）から、体の置き方と器具を返す関数。
// 角度は度、長さは m。左の値を書くと、右は左右対称になる
import type { Muscle } from '../muscles.ts';
import type { RigFrame, Vec3 } from './skeleton.ts';
import type { FormInfo, FormTempo } from './types.ts';
import type { BodyPart } from './shape.ts';
import { FLOOR, dumbbell } from './gear.ts';
import type { Gear, Surface } from './gear.ts';
import { add, addScaled, clamp, dot, lerp, norm, scale, sub, DEG } from './math.ts';
import { ankleOf, armOf, legLength, pinTorso, solve, torso, LEG_STRETCH, SIZE } from './rig.ts';
import type { Arm, ArmReach, ArmState, ArmSwing, Blades, LegPlant, LegSwing, Pose, Rig, SideName, TorsoSpec } from './rig.ts';

// ---------- 動きの形 ----------

/** 体の、この場所が、この器具に触れているはず（寝る・座る・マシンのパッド）。checkMove が、離れていないかを見る */
export interface Touch { part: BodyPart; gear: string; side?: SideName }
/** ある瞬間の、体の置き方と器具 */
export interface Scene extends Pose {
  /** 器具。体の位置から決めるもの（手に持つダンベルなど）は、関数で書くと、解いた体（Rig）を受け取れる */
  gear?: readonly Gear[] | ((rig: Rig) => readonly Gear[]);
  touch?: readonly Touch[];
}
/** 進み具合 u → 体の置き方と器具 */
export type Motion = (u: number) => Scene;
/** 種目の動き。loadMove が、種目の情報（FormInfo）と動きを合わせて返す */
export interface Move { readonly info: FormInfo; readonly at: Motion }

/** 種目の動きを解いて、体の形（rig.frame を体に渡す）と、器具（src/avatar/props.ts に渡す）を出す。frame を渡すと、そこに書く */
export function poseAt(at: Motion, u: number, frame?: RigFrame): { rig: Rig; gear: readonly Gear[]; scene: Scene } {
  const scene = at(clamp(u, 0, 1)), rig = solve(scene, frame);
  return { rig, scene, gear: typeof scene.gear === 'function' ? scene.gear(rig) : scene.gear ?? [] };
}

// ---------- 時間 ----------

export interface Beat {
  /** 進み具合（0〜1） */
  u: number;
  phase: 'out' | 'hold' | 'back' | 'rest';
  /** 力の入れぐあい（0〜1）。部位の光に使う */
  effort: number;
}
/** なめらかに動き出し、なめらかに止まる（0〜1 → 0〜1） */
export const ease = (t: number): number => { const x = clamp(t, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10) * 0.4 + x * x * (3 - 2 * x) * 0.6; };
/** 時間の進み方。始めの姿勢 → 行き → 止める → 戻り → 止める、のくり返し */
export function clock(tempo: FormTempo): { period: number; at(seconds: number): Beat } {
  const { out, hold, back, rest, work } = tempo, period = out + hold + back + rest;
  const rise = (t: number, a: number, b: number): number => a + (b - a) * ease(t);
  return {
    period,
    at(seconds) {
      let t = ((seconds % period) + period) % period;
      if (t < out) return { u: ease(t / out), phase: 'out', effort: work === 'out' ? rise(t / out / 0.45, 0.4, 1) : rise(t / out, 0.4, 0.62) };
      if ((t -= out) < hold) return { u: 1, phase: 'hold', effort: work === 'out' ? 1 : rise(t / hold, 0.62, 0.8) };
      if ((t -= hold) < back) return { u: 1 - ease(t / back), phase: 'back', effort: work === 'out' ? rise(t / back / 0.7, 1, 0.5) : t < back * 0.6 ? rise(t / back / 0.35, 0.8, 1) : rise((t / back - 0.6) / 0.4, 1, 0.55) };
      t -= back;
      return { u: 0, phase: 'rest', effort: rise(t / (rest || 1), work === 'out' ? 0.5 : 0.55, 0.4) };
    },
  };
}
/** 1回の動きの場面: 0 = 始め・1 = 行き・2 = 終わり・3 = 戻り。種目ごとの cueAt（types.ts）は、この順に書く */
export type Step = 0 | 1 | 2 | 3;
/**
 * いまの場面。始めは、止まって構えている間と、動き出しの少し。終わりは、着く手前の少しと、止めている間。
 * 終わりから動き出したら、すぐに「戻り」にする（もう押し上げているのに、「下ろす」のコツが光っている、とならないように）
 */
export function stepOf({ u, phase }: Pick<Beat, 'u' | 'phase'>): Step {
  if (phase === 'rest' || u < 0.01) return 0;
  if (phase === 'hold' || u > 0.99) return 2;
  if (phase === 'back') return 3;
  return u < 0.1 ? 0 : u > 0.9 ? 2 : 1;
}
/** 部位の光（0〜1）。主に使う部位は強く、補助は半分くらい。力を抜いている間も、どちらも消えない（使う所が、いつ見ても分かるように） */
export function glow(info: Pick<FormInfo, 'primary' | 'secondary'>, effort: number): Partial<Record<Muscle, number>> {
  const out: Partial<Record<Muscle, number>> = {};
  for (const m of info.secondary) out[m] = 0.2 + 0.28 * effort;
  out[info.primary] = 0.22 + 0.78 * effort;
  return out;
}

// ---------- 数と道すじ ----------

/** a から b へ、t（0〜1）の割合。数でも、位置でも */
export function mix(a: number, b: number, t: number): number;
export function mix(a: Vec3, b: Vec3, t: number): Vec3;
export function mix(a: number | Vec3, b: number | Vec3, t: number): number | Vec3 {
  return typeof a === 'number' ? a + ((b as number) - a) * t : lerp(a, b as Vec3, t);
}
/** 途中の点を通る、なめらかな道すじ。例: keys(u, [[0, 1.2], [0.4, 1.0], [1, 0.5]])。行きすぎて波打つことはない */
export function keys(u: number, points: readonly (readonly [number, number])[]): number;
export function keys(u: number, points: readonly (readonly [number, Vec3])[]): Vec3;
export function keys(u: number, points: readonly (readonly [number, number | Vec3])[]): number | Vec3 {
  if (typeof points[0]![1] === 'number') return curve(u, points as readonly (readonly [number, number])[]);
  return [0, 1, 2].map(k => curve(u, points.map(([t, v]) => [t, (v as Vec3)[k as 0 | 1 | 2]] as const))) as unknown as Vec3;
}
function curve(u: number, p: readonly (readonly [number, number])[]): number {
  const n = p.length;
  if (u <= p[0]![0]) return p[0]![1];
  if (u >= p[n - 1]![0]) return p[n - 1]![1];
  const h = (i: number): number => p[i + 1]![0] - p[i]![0], d = (i: number): number => (p[i + 1]![1] - p[i]![1]) / h(i);
  const slope = (i: number): number => { // 単調な3次の補間（行きすぎない）
    if (i === 0) return d(0);
    if (i === n - 1) return d(n - 2);
    const a = d(i - 1), b = d(i);
    return a * b <= 0 ? 0 : (3 * (h(i - 1) + h(i))) / ((2 * h(i) + h(i - 1)) / a + (h(i) + 2 * h(i - 1)) / b);
  };
  const i = Math.max(0, p.findIndex(q => q[0] > u) - 1), w = h(i), t = (u - p[i]![0]) / w, a = p[i]![1], b = p[i + 1]![1], limit = (m: number): number => { const s = d(i); return s === 0 ? 0 : clamp(m / s, 0, 3) * s; };
  const m0 = limit(slope(i)), m1 = limit(slope(i + 1));
  return a * (1 + 2 * t) * (1 - t) ** 2 + m0 * w * t * (1 - t) ** 2 + b * t * t * (3 - 2 * t) + m1 * w * t * t * (t - 1);
}
/** 横から見た角度で決めた、床に対する向き（x = 0 の面）。0 = 真下、90 = 前、180 = 真上、−90 = 後ろ。out で外へ開く（度） */
export function aim(deg: number, out = 0): Vec3 {
  const c = Math.cos(out * DEG);
  return [Math.sin(out * DEG), -Math.cos(deg * DEG) * c, Math.sin(deg * DEG) * c];
}
/** 体の横へ上げた、床に対する向き。deg = 上げた角度（0 = 真下、90 = 床と平行、180 = 真上）、front = 真横から前へ寄せる角度（肩甲骨の面は 20〜30） */
export function aside(deg: number, front = 0): Vec3 {
  const s = Math.sin(deg * DEG);
  return [s * Math.cos(front * DEG), -Math.cos(deg * DEG), s * Math.sin(front * DEG)];
}
/** f(x) が 0 になる x を、lo と hi の間で探す（f は、間で1回だけ符号が変わること） */
export function find(lo: number, hi: number, f: (x: number) => number): number {
  let a = lo, b = hi;
  const up = f(b) > f(a);
  for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if ((f(m) > 0) === up) b = m; else a = m; }
  return (a + b) / 2;
}

// ---------- 体の上の点（休めの姿勢での位置。torso(…).at(点, 関節) で、いまの位置になる） ----------

export const SPOT = {
  /** 担いだバーの真ん中（首の付け根の下、僧帽筋の上。胸の関節に付く） */
  barOnBack: [0, 1.418, -0.112] as Vec3,
  /** 肩（上腕骨の頭の高さ。左右の真ん中） */
  shoulders: [0, 1.3928, -0.0032] as Vec3,
  /** ベンチプレスで、バーが触れる所（みぞおちの上、胸のいちばん高い所の少し下）の、バーの真ん中 */
  barOnChest: [0, 1.252, 0.158] as Vec3,
  /** 鎖骨の下（ラットプルダウン・肩のプレス・斜めのプレスで、バーが来る所）の、バーの真ん中 */
  barOnCollar: [0, 1.372, 0.118] as Vec3,
  /** へその上（ロウで、バーが来る所。腰の上の関節 spine2 に付く）の、バーの真ん中 */
  barOnBelly: [0, 1.12, 0.152] as Vec3,
  /** 足の付け根の前（ヒップスラストのバー。骨盤に付く）の、バーの真ん中 */
  barOnHips: [0, 0.945, 0.128] as Vec3,
  /** 肩甲骨の下の端のあたりの、背中の皮ふ（ヒップスラストで、ベンチの角に当たる所。胸に付く） */
  bladeTips: [0, 1.27, -0.114] as Vec3,
} as const;

// ---------- 足 ----------

export interface FeetOptions {
  /** 足の裏の真ん中どうしの間隔。腰幅 0.26、肩幅 0.38 */
  width?: number;
  /** つま先の開き（度） */
  out?: number;
  /** 足の裏の真ん中の、前後と高さ */
  z?: number;
  y?: number;
  /** かかとを上げる角度 */
  heel?: number;
  knee?: Vec3;
}
/** 両足を床（か台）に置く */
export const feet = (o: FeetOptions = {}): LegPlant => ({
  sole: [(o.width ?? 0.26) / 2, o.y ?? 0, o.z ?? 0], out: o.out ?? 15, ...(o.heel ? { heel: o.heel } : {}), ...(o.knee ? { knee: o.knee } : {}),
});

// ---------- 立つ・前に倒れる ----------

type TorsoShape = Omit<TorsoSpec, 'hips'>;
export interface StandOptions extends FeetOptions, TorsoShape {
  /** 膝の曲げ（度）。まっすぐ立つ = 3、軽く曲げる = 15〜20、しゃがむ = 100 以上。始めから終わりまで伸ばしたままの種目は −3（休めの姿勢と同じ） */
  bend?: number;
  /** 骨盤の前後の位置。省くと、重心が足の真ん中に乗る所 */
  hips?: number;
  /** 体の点 [休めの姿勢での位置] が、前後で z に来るように立つ（担いだバーを足の真ん中の上に保つ = { point: SPOT.barOnBack, z: 0 }） */
  over?: { point: Vec3; z: number };
}
type Stance = Pick<Pose, 'hips' | 'lean' | 'turn' | 'tilt' | 'spine' | 'side' | 'twist' | 'neck' | 'look' | 'legs'>;
/**
 * 立つ・前に倒れる・しゃがむ。足の真ん中を z = 0 に置き、膝の曲げと胴の傾きから、骨盤の位置を決める。
 * 前に倒れる種目（ロウ・リアレイズ・ルーマニアンデッドリフト）も、これで lean を大きくする（お尻は、つり合うところまで自然に後ろへ引ける）
 */
export function stand(o: StandOptions = {}): Stance {
  const bend = o.bend ?? 8, legs: LegPlant = { ...feet(o), ...(bend < 0 ? { straight: true } : {}) }, shape = shapeOf(o), ankle = ankleOf(legs), z0 = legs.sole[2];
  const flat = torso({ ...shape, hips: [0, 0, 0] }), side = ankle[0] - SIZE.hip;
  const reach = Math.min(legLength(bend), LEG_STRETCH * (SIZE.thigh + SIZE.shin) - 1e-6);
  const height = (z: number): number => ankle[1] + Math.sqrt(Math.max(0.01, reach * reach - side * side - (ankle[2] - z) ** 2));
  let z = o.hips;
  if (z === undefined && o.over) z = o.over.z - flat.at(o.over.point)[2];
  if (z === undefined) {
    // 重心（胴・頭・垂らした腕・脚）が、足の真ん中の上に来る所
    const trunk = 0.4346 * flat.at([0, 1.17, 0.005], 'spine2')[2] + 0.0694 * flat.at([0, 1.6, 0.012], 'head')[2] + 0.0988 * flat.at(SPOT.shoulders)[2];
    z = find(z0 - 0.75, z0 + 0.3, x => {
      const h = height(x), knee = kneeSpot([x, h], [ankle[2], ankle[1]]);
      return 0.6028 * x + trunk + 0.2832 * (x + 0.41 * (knee - x)) + 0.0866 * (knee + 0.45 * (ankle[2] - knee)) + 0.0274 * (z0 - 0.01) - z0;
    });
  }
  return { ...shape, hips: [0, height(z), z], legs };
}
/** 横から見た膝の前後の位置（股関節・足首は [前後, 高さ]） */
function kneeSpot(hip: readonly [number, number], ankle: readonly [number, number]): number {
  const dz = ankle[0] - hip[0], dy = ankle[1] - hip[1], d = Math.hypot(dz, dy), a = SIZE.thigh, b = SIZE.shin;
  const k = clamp((a * a - b * b + d * d) / (2 * d), 0, a), h = Math.sqrt(Math.max(0, a * a - k * k));
  return hip[0] + (dz * k) / d - (dy * h) / d; // 膝は前へ
}
const shapeOf = (o: TorsoShape): TorsoShape => {
  const out: TorsoShape = {};
  for (const k of ['lean', 'turn', 'tilt', 'spine', 'side', 'twist', 'neck', 'look'] as const) if (o[k] !== undefined) Object.assign(out, { [k]: o[k] });
  return out;
};

// ---------- 寝る・座る ----------

/** 皮ふがクッションに沈む分 */
const SINK = 0.006;
/** 座ったときの、股関節から座面までの高さ（お尻の下の厚み。やわらかいクッションに、皮ふが 2〜3cm 沈む） */
const SEAT_HEIGHT = 0.1165;
const BUTT: Vec3 = [0, 0.905, -0.121], BLADE: Vec3 = [0, 1.345, -0.124], BELLY: Vec3 = [0, 0.96, 0.12], RIBS: Vec3 = [0, 1.275, 0.146];

export interface LieOptions extends TorsoShape {
  /** 面に沿った、お尻の位置のずれ（頭の方へ＋。平らなベンチ・床で使う） */
  slide?: number;
  /** うつ伏せ（面の along を、頭の向き ＋z にして使う） */
  down?: boolean;
}
/**
 * 面（ベンチ・床・背もたれ）に背中を付ける。お尻と肩甲骨の両方が面に触れるように、骨盤の位置と傾きを決める。
 * 背骨を反らせる（spine を負にする）と、お尻と肩を付けたまま、胸が上がる
 */
export function lieOn(s: Surface, o: LieOptions = {}): TorsoSpec {
  const shape = shapeOf(o), low = o.down ? BELLY : BUTT, high = o.down ? RIBS : BLADE;
  const zero = torso({ ...shape, lean: 0, hips: [0, 0, 0] }), a = zero.at(low, 'pelvis'), b = zero.at(high, 'chest');
  const angle = (v: Vec3): number => Math.atan2(v[2], v[1]) / DEG; // まっすぐ上から、前へ倒れた角度
  const lean = angle(s.along) - angle(sub(b, a));
  const t: TorsoSpec = { ...shape, lean, hips: [0, 0, 0] }, p = torso(t).at(low, 'pelvis');
  const spot = add(addScaled(s.point, norm(s.along), o.slide ?? 0), scale(norm(s.normal), -SINK));
  return { ...t, hips: sub(spot, p) };
}
/** 背もたれのある椅子・斜めのベンチに座る（背中とお尻の両方を付ける）。平らなベンチなら、寝る */
export function sitOn(b: { back: Surface; seat: Surface }, o: LieOptions = {}): TorsoSpec {
  const t = lieOn(b.back, o), n = norm(b.seat.normal), up = norm(b.back.along);
  if (Math.abs(dot(up, n)) < 0.05) return t;
  // 背もたれに沿って上下にずらし、お尻が座面にちょうど乗る所を探す
  const gap = dot(sub(t.hips, b.seat.point), n) - (SEAT_HEIGHT - SINK);
  return { ...t, hips: addScaled(t.hips, up, -gap / dot(up, n)) };
}
/** 背もたれのない座面に座る。lean で胴を前後に傾ける。z は座面の上での、お尻の前後の位置 */
export const sitAt = (seat: Surface, o: TorsoShape & { z?: number } = {}): TorsoSpec =>
  ({ ...shapeOf(o), hips: [0, seat.point[1] + SEAT_HEIGHT - SINK, o.z ?? seat.point[2]] });
/** 床に寝る（あおむけ）。頭は −z の側 */
export const lieOnFloor = (o: LieOptions = {}): TorsoSpec => lieOn(FLOOR, o);

// ---------- ひざをつく・ぶら下がる ----------

/** 両ひざを床につく。hip = 太ももの前への傾き（0 = ひざの真上にお尻、＋でお尻が前へ出て体が倒れる、−でかかとの方へ座る） */
export function kneel(o: TorsoShape & { hip?: number; z?: number; width?: number } = {}): Pick<Pose, 'hips' | 'legs' | 'lean' | 'spine' | 'neck'> {
  const hip = o.hip ?? 0, x = (o.width ?? 0.2) / 2, up: Vec3 = [0, Math.cos(hip * DEG), Math.sin(hip * DEG)];
  const spread = clamp((x - SIZE.hip) / SIZE.thigh, -0.5, 0.5), length = SIZE.thigh * Math.sqrt(1 - spread * spread), knee: Vec3 = [x, 0.062, o.z ?? 0];
  const hips = addScaled([0, knee[1], knee[2]], up, length);
  // すねは床の上で後ろへ伸ばす。足の甲は寝かせる
  const thigh = scale(add(scale(up, -length), [x - SIZE.hip, 0, 0]), 1 / SIZE.thigh), shin: Vec3 = [0, -0.018, -1];
  const legs: LegSwing = { thigh, bend: angleOf(thigh, shin), toward: [0, 0, -1], ankle: -52 };
  return { ...shapeOf(o), hips, legs };
}
const angleOf = (a: Vec3, b: Vec3): number => Math.acos(clamp(dot(norm(a), norm(b)), -1, 1)) / DEG;
/** 肩（左右の真ん中）が at に来るように、胴を置く（懸垂・ディップ・ぶら下がり） */
export const shouldersAt = (at: Vec3, shape: TorsoShape = {}): TorsoSpec => pinTorso(shapeOf(shape), SPOT.shoulders, at);
export { pinTorso, torso };

// ---------- 手 ----------

export type GripStyle =
  | 'over'     // 順手（親指が内側）: プレス・ラットプルダウン・デッドリフト
  | 'under'    // 逆手（親指が外側）: カール
  | 'neutral'; // 縦握り（親指が上か前）: ロープ・平行な取っ手
export interface HoldOptions {
  /** 両手の間隔（握りの中心どうし） */
  width: number;
  style?: GripStyle;
  /** 肘を出す方 */
  elbow: Vec3;
  /** 手首の反り（＋で手の甲の側へ）。プレスは 10〜20（バーが前腕の真上に乗る）、引く種目は 0 */
  wrist?: number;
  /** 縦握りの、親指の向き（省くと上） */
  thumb?: Vec3;
  close?: number;
  r?: number;
}
/** 横に長いバーを、両手で持つ。at はバーの真ん中 */
export function hold(at: Vec3, o: HoldOptions): ArmReach {
  const thumb: Vec3 = o.style === 'neutral' ? o.thumb ?? [0, 1, 0] : o.thumb ?? (o.style === 'under' ? [1, 0, 0] : [-1, 0, 0]);
  return { grip: [at[0] + o.width / 2, at[1], at[2]], thumb, elbow: o.elbow, wrist: o.wrist ?? 0, ...(o.close === undefined ? {} : { close: o.close }), ...(o.r === undefined ? {} : { r: o.r }) };
}
/** 腕を体の横に下ろす。out = 体から離す角度、turn = 手のひらの向き（90 = 体の方を向く） */
export const armsDown = (o: { out?: number; front?: number; turn?: number; bend?: number; close?: number } = {}): ArmSwing =>
  ({ upper: aim(o.front ?? 0, o.out ?? 10), bend: o.bend ?? 10, toward: [0, 0, 1], turn: o.turn ?? 90, close: o.close ?? 1 });
/** 手のひらを、体や台の上の点に当てる（握らない）。palm = 手のひらを向ける方、thumb = 親指の側 */
export const touchAt = (at: Vec3, palm: Vec3, thumb: Vec3, elbow: Vec3): ArmReach => ({ grip: at, palm, thumb, elbow, close: -0.1, r: 0 });
/** 肘の曲げが bend 度なら 0。曲がりすぎなら負、伸びすぎ・届かないなら正 */
const straightness = ({ state }: { state: ArmState }, bend: number): number => (state.miss > 0 && state.stretch > 0.9 ? 1 + state.miss : bend - state.bend);
/**
 * 腕がほぼ伸びる所（肘の曲げが bend 度になる所）まで、start から dir の方へ進めた、バーの真ん中の位置。
 * 始めの姿勢（ベンチプレスで腕を伸ばす・ラットプルダウンで上にぶら下がる）を決めるのに使う。gripWith は hold(…) などの、行き先から腕を決める関数
 */
export const reachTo = (t: TorsoSpec, start: Vec3, dir: Vec3, gripWith: (at: Vec3) => Arm, bend = 9, blades: Blades = {}): Vec3 =>
  addScaled(start, norm(dir), find(0, 0.8, s => straightness(armOf(t, gripWith(addScaled(start, norm(dir), s)), blades), bend)));
/**
 * reachTo の逆: 手 arm を動かさずに、腕がほぼ伸びるように胴を置く。肩（左右の真ん中）を、手から dir の方へ離す。
 * 床から引く・体を腕で支える（dir = 上）、ぶら下がる（dir = 下）種目に使う
 */
export function fromHands(arm: ArmReach, dir: Vec3, shape: TorsoShape = {}, bend = 9, blades: Blades = {}): TorsoSpec {
  const from: Vec3 = [0, arm.grip[1], arm.grip[2]], body = (s: number): TorsoSpec => shouldersAt(addScaled(from, norm(dir), s), shape);
  return body(find(0.3, 0.8, s => straightness(armOf(body(s), arm, blades), bend)));
}

/**
 * 肘を止めて前腕だけを回す種目（バーのカール・プレスダウン・スカルクラッシャー）の、バーの真ん中。
 * ダンベルカールと同じ書き方（ArmSwing）で決めた手の高さと前後に、バーを置く。turn は、下から握る 0・上から握る 180
 */
export const barOf = (t: TorsoSpec, swing: ArmSwing, blades: Blades = {}): Vec3 => { const { grip } = armOf(t, swing, blades).state; return [0, grip[1], grip[2]]; };

/** 両手のダンベル（解いた手の位置に、そのまま持たせる）。gear: rig => dumbbells(rig) のように使う */
export const dumbbells = (rig: Rig): Gear[] => [dumbbell(rig.arm.L.grip, rig.arm.L.thumb, '左のダンベル'), dumbbell(rig.arm.R.grip, rig.arm.R.thumb, '右のダンベル')];
