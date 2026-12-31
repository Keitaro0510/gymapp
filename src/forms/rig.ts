// 骨組みと IK（three を読まない、純粋な計算）。
// 「体の置き方」（Pose）から、すべての関節の位置と回転（RigFrame）を出す。座標と関節の約束は skeleton.ts
//
// 右半身は、左右を入れかえて左として解き、最後に戻す。だから、中の計算は左だけを考えればよい。
// 角度はすべて度、長さは m
import { JOINTS, REST_AXES, REST_CENTER, REST_LEFT, restOf } from './skeleton.ts';
import type { CenterJoint, JointName, Quat, RigFrame, SideJoint, Vec3 } from './skeleton.ts';
import { across, add, addScaled, angleBetween, anyAcross, clamp, cross, dist, dot, flip, len, norm, qAxis, qBetween, qFlip, qFrame, qInv, qMul, qRot, qSlerp, qTwist, scale, smooth, sub, DEG, IDENTITY } from './math.ts';

// ---------- 体の置き方 ----------

/** 左右の値。1つだけ書くと「左の値」とみなして、右は左右対称にする。左右で違うときは { L, R }（R も、実際の座標で書く） */
export type Sides<T> = T | { readonly L: T; readonly R: T };

/** 骨盤の位置と、胴の曲げ */
export interface TorsoSpec {
  /** 骨盤（左右の股関節の真ん中）の位置 */
  hips: Vec3;
  /** 骨盤の前への傾き。0 = まっすぐ立つ、90 = うつ伏せ、−90 = あおむけ */
  lean?: number;
  /** 上から見た体の向き（左へ回ると＋） */
  turn?: number;
  /** 横への傾き（左へ倒れると＋） */
  tilt?: number;
  /** 背骨の曲げの合計（＋で丸まる、−で反る）。3つ並べると [腰, みぞおちの裏, 胸] に分けて決める */
  spine?: number | readonly [number, number, number];
  /** 背骨の横曲げ（左へ＋） */
  side?: number;
  /** 背骨のひねり（胸が左を向くと＋） */
  twist?: number;
  /** 首の曲げ（＋であごを引く、−で上を向く）。胸からの角度。2つ並べると [首の付け根, 頭の付け根]（[−, ＋] で、前を向いたまま頭を後ろへ引く） */
  neck?: number | readonly [number, number];
  /** 首のひねり（左を向くと＋） */
  look?: number;
}

/** 肩甲骨（鎖骨も一緒に動く）。腕を上げた分は自動で足すので、すくめる・寄せるときだけ書く */
export interface Blades {
  /** 上げる（すくめる）と＋、下げると− */
  up?: number;
  /** 後ろへ寄せると＋、前へ出すと− */
  back?: number;
}

/** 腕の決め方 その1: 手の行き先から、肘と肩の角度を計算する（バー・取っ手・ケーブル） */
export interface ArmReach {
  /** 握りの中心（手のひらの、指の付け根のあたり）の行き先 */
  grip: Vec3;
  /** 握った棒に沿って、親指のある側の向き。順手・逆手・縦握りは、これで決まる（左手の値） */
  thumb: Vec3;
  /** 肘を出す方（およその向き。例: 下と外 = [1, −1, 0]） */
  elbow: Vec3;
  /** 手首の反り（＋で手の甲の側へ反る。0 = 前腕とまっすぐ） */
  wrist?: number;
  /** 手のひらを向ける方。床やベンチに手をつくときなど、手首の反りの代わりに書く */
  palm?: Vec3;
  /** 指の握り。0 = 開く、1 = 握る（省くと 1） */
  close?: number;
  /** 握るものの半径（省くとバーの 0.014）。手をつくだけなら 0 */
  r?: number;
}

/** 腕の決め方 その2: 上腕の向きと、肘の角度から決める（ダンベルのカール・レイズなど、手が自由なとき） */
export interface ArmSwing {
  /** 上腕の向き（肩 → 肘） */
  upper: Vec3;
  /** 肘の曲げ（0 = まっすぐ） */
  bend: number;
  /** 肘を曲げると、手が近づいていく方（およその向き） */
  toward: Vec3;
  /** 手のひらの向き（前腕のひねり）。0 = 上向きのカール、90 = 縦握り（ハンマー）、180 = いっぱいに内へひねる */
  turn: number;
  wrist?: number;
  close?: number;
  r?: number;
}
export type Arm = ArmReach | ArmSwing;

/** 脚の決め方 その1: 足を床や台に置く。股関節と膝の角度は計算で出る */
export interface LegPlant {
  /** 足の裏の真ん中（かかととつま先の中間）の位置。y は床や台の高さ */
  sole: Vec3;
  /** つま先の開き（外へ＋。省くと 18 = 休めの姿勢の開き） */
  out?: number;
  /** かかとを上げる角度（つま先立ち） */
  heel?: number;
  /** 足を置く面。省くと床（up = 上、toe = 前）。レッグプレスの台なら、up = 台から体へ向かう方、toe = つま先の方 */
  up?: Vec3;
  toe?: Vec3;
  /** 膝を出す方。省くと、つま先の向き */
  knee?: Vec3;
  /** 台ごと足が動く種目は true（省くと、足は動かないものとして確かめる） */
  moving?: boolean;
  /** 膝を、まっすぐ立った体と同じ −3度に伸ばす（省くと 3度で止まる）。始めから終わりまで膝を曲げない種目だけ */
  straight?: boolean;
}

/** 脚の決め方 その2: 太ももの向きと、膝の角度から決める（足が浮いている・膝をついているとき） */
export interface LegSwing {
  /** 太ももの向き（股関節 → 膝） */
  thigh: Vec3;
  /** 膝の曲げ（0 = まっすぐ） */
  bend: number;
  /** 膝を曲げると、足が近づいていく方。省くと、体の後ろ側 */
  toward?: Vec3;
  /** 足首（0 = すねと直角、＋でつま先を上げる、−で伸ばす） */
  ankle?: number;
  /** つま先の開き（膝の向きから。省くと、休めの姿勢と同じ 18度） */
  out?: number;
  /** 足の指（＋で反らす） */
  toes?: number;
}
export type Leg = LegPlant | LegSwing;

/** 体の置き方 */
export interface Pose extends TorsoSpec {
  blades?: Sides<Blades>;
  arms: Sides<Arm>;
  legs: Sides<Leg>;
}

// ---------- 休めの姿勢から測った寸法（左側） ----------

/** 2本の骨と、曲げの軸（この軸まわりの＋の回転で曲がる） */
interface Limb {
  /** 根もとの骨・先の骨（休めの姿勢の W での矢印） */
  readonly a: Vec3;
  readonly b: Vec3;
  readonly flex: Vec3;
  /** 休めの姿勢での曲げ */
  readonly bend0: number;
  /** 骨の長さの和 */
  readonly full: number;
}
function limb(root: Vec3, mid: Vec3, end: Vec3, flex: Vec3): Limb {
  const a = sub(mid, root), b = sub(end, mid);
  const pa = across(a, flex)!, pb = across(b, flex)!;
  const bend0 = Math.atan2(dot(cross(pa, pb), flex), dot(pa, pb)) / DEG;
  return { a, b, flex, bend0, full: len(a) + len(b) };
}
/** 曲げ bend のときの、先の骨（休めの姿勢の向きのまま） */
const lower = (l: Limb, bend: number): Vec3 => qRot(qAxis(l.flex, bend - l.bend0), l.b);
/** 根もとから先までの長さ d になる曲げ（曲がる向きにしか曲がらない） */
function bendFor(l: Limb, d: number): number {
  const ax = dot(l.a, l.flex), bx = dot(l.b, l.flex);
  const pa = Math.sqrt(dot(l.a, l.a) - ax * ax), pb = Math.sqrt(dot(l.b, l.b) - bx * bx);
  const c = (d * d - (ax + bx) ** 2 - pa * pa - pb * pb) / (2 * pa * pb);
  return Math.acos(clamp(c, -1, 1)) / DEG;
}
const reachOf = (l: Limb, bend: number): number => len(add(l.a, lower(l, bend)));

const ARM = limb(REST_LEFT.arm, REST_LEFT.fore, REST_LEFT.hand, scale(norm(REST_AXES.elbow), -1));
const LEG = limb(REST_LEFT.thigh, REST_LEFT.shin, REST_LEFT.foot, [1, 0, 0]);
const FORE_AXIS = norm(ARM.b);
const ALONG0 = norm(REST_AXES.handAlong), ACROSS0 = norm(REST_AXES.handAcross), PALM0 = norm(REST_AXES.handPalm);

/** 腕をここまで伸ばせる（骨の長さの和に対する割合）。0.998 は、肘が約7度だけ曲がった、見た目にはまっすぐな形 */
export const MAX_STRETCH = 0.998;
/** 脚は、膝が約3度の所まで。休めの姿勢の体は、この数え方だと膝が −3度なので、7度では、立ち切っても、横から見ると 10度曲がって見える */
export const LEG_STRETCH = 0.9995;
/** 肘・膝の、計算で許すいちばん深い曲げ */
const MAX_BEND = 155;

/** 握りの中心: 手首から、指の方へ GRIP_ALONG・手のひらの面の方へ（皮ふまで PALM_SKIN ＋ 握るものの半径） */
export const GRIP_ALONG = 0.08;
export const PALM_SKIN = 0.016;
export const BAR_R = 0.014;
const gripOffset = (r: number): Vec3 => add(scale(ALONG0, GRIP_ALONG), scale(PALM0, PALM_SKIN + r));

/** 骨の長さなど（種目を書くときの目安。m） */
export const SIZE = {
  upperArm: len(ARM.a), foreArm: len(ARM.b), thigh: len(LEG.a), shin: len(LEG.b),
  /** 肩・股関節の、体の真ん中からの距離 */
  shoulder: REST_LEFT.arm[0], hip: REST_LEFT.thigh[0],
  /** 足の裏 → 足首の高さ。足の裏の真ん中は、足首より midFoot だけつま先寄り */
  ankle: REST_LEFT.foot[1], midFoot: 0.042,
  /** 腕を伸ばしたときの、肩 → 握りの中心 */
  armToGrip: reachOf(ARM, 8) + GRIP_ALONG,
} as const;

/** 足: 休めの姿勢での、足の裏の真ん中と、つま先の開き（体のデータの足の裏から測った。足の長さは 25cm） */
const SOLE0: Vec3 = [0.104, 0, 0.041];
export const REST_OUT = 18;
/** 足の裏の真ん中から、かかとの後ろ・つま先の先まで */
export const HALF_FOOT = 0.125;

/** 膝の曲げ → 股関節から足首までの距離、とその逆 */
export const legLength = (bend: number): number => reachOf(LEG, bend);
export const kneeFor = (distance: number): number => bendFor(LEG, distance);
/** 肘の曲げ → 肩から手首までの距離 */
export const armLength = (bend: number): number => reachOf(ARM, bend);

// ---------- 胴 ----------

type Joint = { p: Vec3; q: Quat };
type Center = Record<CenterJoint, Joint>;
const X: Vec3 = [1, 0, 0], Y: Vec3 = [0, 1, 0], Z: Vec3 = [0, 0, 1];
const after = (parent: Joint, from: Vec3, to: Vec3, turn: Quat): Joint => ({ p: add(parent.p, qRot(parent.q, sub(to, from))), q: qMul(parent.q, turn) });

function solveTorso(t: TorsoSpec): Center {
  const c = REST_CENTER, s = t.spine ?? 0, side = t.side ?? 0, tw = t.twist ?? 0, n = t.neck ?? 0, lk = t.look ?? 0;
  const b = typeof s === 'number' ? [s * 0.4, s * 0.35, s * 0.25] as const : s, nod = typeof n === 'number' ? [n * 0.5, n * 0.5] as const : n;
  // 横曲げは背骨の全体で、ひねりはほとんど胸で起きる
  const bend = (f: number, sd: number, w: number): Quat => qMul(qMul(qAxis(Y, w), qAxis(X, f)), qAxis(Z, -sd));
  const pelvis: Joint = { p: t.hips, q: qMul(qMul(qAxis(Y, t.turn ?? 0), qAxis(X, t.lean ?? 0)), qAxis(Z, -(t.tilt ?? 0))) };
  const spine1 = after(pelvis, c.pelvis, c.spine1, bend(b[0], side * 0.3, tw * 0.15));
  const spine2 = after(spine1, c.spine1, c.spine2, bend(b[1], side * 0.4, tw * 0.35));
  const chest = after(spine2, c.spine2, c.chest, bend(b[2], side * 0.3, tw * 0.5));
  const neck = after(chest, c.chest, c.neck, bend(nod[0], 0, lk * 0.5));
  const head = after(neck, c.neck, c.head, bend(nod[1], 0, lk * 0.5));
  return { pelvis, spine1, spine2, chest, neck, head };
}

/** 胴だけを解いたもの。体の上の点（休めの姿勢での位置で書く）が、いまどこにあるかを知るのに使う */
export interface Torso {
  readonly spec: TorsoSpec;
  /** 休めの姿勢で rest にあった点の、いまの位置（joint に付いているとして。省くと胸） */
  at(rest: Vec3, joint?: CenterJoint): Vec3;
  /** 休めの姿勢で v を向いていた向きの、いまの向き */
  dir(v: Vec3, joint?: CenterJoint): Vec3;
}
export function torso(spec: TorsoSpec): Torso {
  const c = solveTorso(spec);
  return {
    spec,
    at: (rest, joint = 'chest') => add(c[joint].p, qRot(c[joint].q, sub(rest, REST_CENTER[joint]))),
    dir: (v, joint = 'chest') => qRot(c[joint].q, v),
  };
}
/** 体の上の点 rest（休めの姿勢での位置。joint に付いている）が to に来るように、骨盤の位置を決める */
export function pinTorso(spec: Omit<TorsoSpec, 'hips'>, rest: Vec3, to: Vec3, joint: CenterJoint = 'chest'): TorsoSpec {
  const zero: TorsoSpec = { ...spec, hips: [0, 0, 0] };
  return { ...spec, hips: sub(to, torso(zero).at(rest, joint)) };
}

// ---------- 腕 ----------

/**
 * 腕を上げたときに、鎖骨と肩甲骨が一緒に上がる角度。30度を超えた分の、およそ 1/3。
 * 肩甲骨の関節は鎖骨の内側の端のまわりに回すので、そのまま 1/3 だと、横に上げただけで肩が5cmも上がり「すくめた肩」に見える。
 * そこで、上げ始めは小さく、頭の上に近づくほど大きくする（90度で約11度、真上で約40度）
 */
export function shoulderLift(elevation: number): number {
  const x = clamp((elevation - 30) / 150, 0, 1);
  return 40 * x * (0.35 + 0.65 * x);
}

type Side = Record<SideJoint, Joint>;
export interface ArmState {
  /** 手の行き先と、実際の手のずれ（m）。届いていれば 0 */
  miss: number;
  /** 腕の伸び（肩 → 手首の距離 ÷ 骨の長さの和） */
  stretch: number;
  /** 肘の曲げ・前腕のひねり（0 = 上向きのカール、90 = 縦、180 = 内へいっぱい） */
  bend: number;
  turn: number;
  /** 握りの中心・親指の側の向き・手のひらの向き */
  grip: Vec3;
  thumb: Vec3;
  palm: Vec3;
  close: number;
  /** 握っているものの半径 */
  r: number;
  /** 手の行き先を決めて解いたか（その1） */
  reach: boolean;
}
export interface LegState {
  miss: number;
  stretch: number;
  bend: number;
  /** 足を床や台に置いているか */
  plant: LegPlant | null;
  /** かかとの後ろ・つま先の先（足の裏） */
  heel: Vec3;
  tip: Vec3;
}

const isReach = (a: Arm): a is ArmReach => 'grip' in a;
const isPlant = (l: Leg): l is LegPlant => 'sole' in l;

function solveArm(chest: Joint, goal: Arm, blades: Blades): { side: Pick<Side, 'clav' | 'sh' | 'arm' | 'elb' | 'fore' | 'twist' | 'hand' | 'fingA' | 'fingB' | 'thumb'>; state: ArmState } {
  const R = REST_LEFT;
  const clavP = add(chest.p, qRot(chest.q, sub(R.clav, REST_CENTER.chest)));
  let clavQ: Quat = chest.q, S: Vec3 = clavP;
  /** 上腕の向きから、肩甲骨と肩の位置を決める */
  const placeShoulder = (upper: Vec3): void => {
    const e = angleBetween(qRot(qInv(chest.q), upper), [0, -1, 0]);
    clavQ = qMul(chest.q, qMul(qAxis(Z, (blades.up ?? 0) + shoulderLift(e)), qAxis(Y, blades.back ?? 0)));
    S = add(clavP, qRot(clavQ, sub(R.arm, R.clav)));
  };
  const r = goal.r ?? BAR_R, close = goal.close ?? 1, off = gripOffset(r);
  let armQ: Quat, bend: number, handQ: Quat, miss = 0;

  if (isReach(goal)) {
    const thumb = norm(goal.thumb);
    /** 前腕の向き f に合わせた、手の回転 */
    const handFor = (f: Vec3): Quat => {
      if (goal.palm) return qFrame(ACROSS0, PALM0, thumb, goal.palm);
      const straight = across(f, thumb) ?? anyAcross(thumb);
      return qFrame(ACROSS0, ALONG0, thumb, qRot(qAxis(thumb, goal.wrist ?? 0), straight));
    };
    const lo = reachOf(ARM, MAX_BEND), hi = MAX_STRETCH * ARM.full;
    placeShoulder([0, -1, 0]);
    // 前腕の向き f と、上腕の向き u（肩の位置が決まる）。はじめの見当は、どちらも手の方
    let f = norm(sub(goal.grip, S)), u = f, f0: Vec3 = f, u0: Vec3 = f, df0: Vec3 = [0, 0, 0], du0 = df0;
    armQ = IDENTITY; handQ = IDENTITY; bend = 0;
    // 手の向き → 手首の位置 → 肘 → 前腕の向き → 手の向き … と、肩の動きを、くり返して合わせる。肘は毎回解くので、手はいつも行き先にぴったり来る。
    // 手首を反らすと行ったり来たりし、真上に伸ばすとゆっくりしか近づかないので、直前の2回の進み方から、行き着く所を見積もって進む（ふつうの腕は 8回くらいで合う）
    for (let i = 0; i < 40; i++) {
      placeShoulder(u);
      handQ = handFor(f);
      const wrist = sub(goal.grip, qRot(handQ, off));
      const to = sub(wrist, S), d = len(to), dir = norm(to);
      bend = bendFor(ARM, clamp(d, lo, hi));
      miss = Math.max(0, d - hi, lo - d);
      const w = add(ARM.a, lower(ARM, bend));
      const pole = across(goal.elbow, dir) ?? anyAcross(dir);
      armQ = qFrame(w, ARM.flex, dir, cross(pole, dir));
      const f1 = norm(qRot(armQ, lower(ARM, bend))), u1 = norm(qRot(armQ, ARM.a)), df = sub(f1, f), du = sub(u1, u), ddf = sub(df, df0), ddu = sub(du, du0);
      if (dot(df, df) + dot(du, du) < 1e-16) break;
      const k = i ? clamp((dot(df, ddf) + dot(du, ddu)) / (dot(ddf, ddf) + dot(ddu, ddu) || 1), -1, 0.9) : 0;
      f = norm(addScaled(f1, sub(f1, f0), -k)); u = norm(addScaled(u1, sub(u1, u0), -k));
      f0 = f1; u0 = u1; df0 = df; du0 = du;
    }
  } else {
    const upper = norm(goal.upper);
    placeShoulder(upper);
    bend = goal.bend;
    const to = across(goal.toward, upper) ?? anyAcross(upper);
    armQ = qFrame(ARM.a, ARM.flex, upper, cross(upper, to));
    const f = norm(qRot(armQ, lower(ARM, bend)));
    const base = across(qRot(armQ, scale(ARM.flex, -1)), f) ?? anyAcross(f);
    const thumb = qRot(qAxis(f, goal.turn), base);
    handQ = qFrame(ACROSS0, ALONG0, thumb, qRot(qAxis(thumb, goal.wrist ?? 0), f));
  }

  const E = add(S, qRot(armQ, ARM.a));
  const foreQ = qMul(armQ, qAxis(ARM.flex, bend - ARM.bend0));
  const W = add(E, qRot(foreQ, ARM.b));
  // 前腕のひねり: 0（休め = 手のひらが前）から、内へ 180度くらいまで。境目が動きの途中に来ないように、85度を中心に数える
  let turn = qTwist(qMul(qInv(foreQ), handQ), FORE_AXIS);
  if (turn < 85 - 180) turn += 360;
  const twistQ = qMul(foreQ, qAxis(FORE_AXIS, turn / 2));

  const fingA: Joint = { p: add(W, qRot(handQ, sub(R.fingA, R.hand))), q: qMul(handQ, qAxis(ACROSS0, -FINGER_A * close)) };
  const fingB: Joint = { p: add(fingA.p, qRot(fingA.q, sub(R.fingB, R.fingA))), q: qMul(fingA.q, qAxis(ACROSS0, -FINGER_B * close)) };
  const thumb: Joint = { p: add(W, qRot(handQ, sub(R.thumb, R.hand))), q: qMul(handQ, qSlerp(IDENTITY, THUMB_CLOSED, close)) };
  return {
    side: {
      clav: { p: clavP, q: clavQ }, sh: { p: S, q: qSlerp(clavQ, armQ, 0.5) }, arm: { p: S, q: armQ },
      elb: { p: E, q: qSlerp(armQ, foreQ, 0.5) }, fore: { p: E, q: foreQ },
      twist: { p: add(E, qRot(foreQ, sub(R.twist, R.fore))), q: twistQ }, hand: { p: W, q: handQ }, fingA, fingB, thumb,
    },
    state: {
      miss, stretch: dist(S, W) / ARM.full, bend, turn, close, r, reach: isReach(goal),
      grip: add(W, qRot(handQ, off)), thumb: qRot(handQ, ACROSS0), palm: qRot(handQ, PALM0),
    },
  };
}
/** 握ったときの指の曲げ（中指の、付け根・真ん中）と、親指の回し方。太さ 28mm の棒を握る形（指ごとの違いは src/avatar/skin.ts） */
const FINGER_A = 40, FINGER_B = 83;
const THUMB_CLOSED = ((): Quat => {
  // 親指の付け根から先への向き（手の座標: 指の方・親指の側・手のひらの面の方）を、開いた形から、棒を巻く形へ
  const h = (a: number, c: number, p: number): Vec3 => add(add(scale(ALONG0, a), scale(ACROSS0, c)), scale(PALM0, p));
  return qBetween(h(0.0316, 0.0263, 0.0137), h(0.0314, 0.0208, 0.022));
})();

// ---------- 脚 ----------

/** 足を置いたときの、足の向きと足首の位置（股関節の位置によらない） */
function placeFoot(goal: LegPlant): { up: Vec3; out: number; heading(deg: number): Vec3; flat: Quat; q: Quat; ankle: Vec3 } {
  const R = REST_LEFT, up = norm(goal.up ?? Y), toe = across(goal.toe ?? Z, up) ?? anyAcross(up), out = goal.out ?? REST_OUT;
  const heading = (deg: number): Vec3 => qRot(qAxis(up, deg), toe);
  const flat = qFrame(Y, [Math.sin(REST_OUT * DEG), 0, Math.cos(REST_OUT * DEG)], up, heading(out));
  const ball = add(goal.sole, qRot(flat, sub(R.toes, SOLE0)));
  const q = goal.heel ? qMul(qAxis(cross(up, heading(out)), goal.heel), flat) : flat;
  return { up, out, heading, flat, q, ankle: add(ball, qRot(q, sub(R.foot, R.toes))) };
}
/** 足を置いたときの、足首の位置（左） */
export const ankleOf = (goal: LegPlant): Vec3 => placeFoot(goal).ankle;

function solveLeg(pelvis: Joint, goal: Leg): { side: Pick<Side, 'hipj' | 'thigh' | 'kne' | 'shin' | 'foot' | 'toes'>; state: LegState } {
  const R = REST_LEFT;
  const H = add(pelvis.p, qRot(pelvis.q, sub(R.thigh, REST_CENTER.pelvis)));
  let thighQ: Quat, shinQ: Quat, footQ: Quat, toesQ: Quat, bend: number, miss = 0;
  if (isPlant(goal)) {
    const foot = placeFoot(goal), { up, out, heading } = foot, A = foot.ankle;
    footQ = foot.q; toesQ = foot.flat;
    const to = sub(A, H), d = len(to), dir = norm(to);
    const lo = reachOf(LEG, MAX_BEND), hi = LEG_STRETCH * LEG.full;
    bend = bendFor(LEG, clamp(d, lo, hi)) * (goal.straight ? -1 : 1);
    miss = Math.max(0, d - hi, lo - d);
    // 膝はつま先の向きへ。まっすぐ立つときは、休めの姿勢と同じく、膝のお皿がつま先より少し内（前）を向く
    const pole = goal.knee ?? add(heading(out - REST_OUT * (1 - smooth(bend, 5, 60))), scale(up, 0.6));
    const p = across(pole, dir) ?? anyAcross(dir);
    thighQ = qFrame(add(LEG.a, lower(LEG, bend)), LEG.flex, dir, cross(p, dir));
    shinQ = qMul(thighQ, qAxis(LEG.flex, bend - LEG.bend0));
  } else {
    const thigh = norm(goal.thigh);
    bend = goal.bend;
    const back = qRot(qBetween(qRot(pelvis.q, norm(LEG.a)), thigh), qRot(pelvis.q, [0, 0, -1]));
    const to = across(goal.toward ?? back, thigh) ?? anyAcross(thigh);
    thighQ = qFrame(LEG.a, LEG.flex, thigh, cross(thigh, to));
    shinQ = qMul(thighQ, qAxis(LEG.flex, bend - LEG.bend0));
    footQ = qMul(qMul(shinQ, qAxis(X, -(goal.ankle ?? 0))), qAxis(Y, (goal.out ?? REST_OUT) - REST_OUT));
    toesQ = qMul(footQ, qAxis(X, -(goal.toes ?? 0)));
  }
  const K = add(H, qRot(thighQ, LEG.a)), A = add(K, qRot(shinQ, LEG.b)), T = add(A, qRot(footQ, sub(R.toes, R.foot)));
  const axis: Vec3 = [Math.sin(REST_OUT * DEG), 0, Math.cos(REST_OUT * DEG)];
  return {
    side: {
      hipj: { p: H, q: qSlerp(pelvis.q, thighQ, 0.5) }, thigh: { p: H, q: thighQ }, kne: { p: K, q: qSlerp(thighQ, shinQ, 0.5) },
      shin: { p: K, q: shinQ }, foot: { p: A, q: footQ }, toes: { p: T, q: toesQ },
    },
    state: {
      miss, stretch: dist(H, A) / LEG.full, bend, plant: isPlant(goal) ? goal : null,
      heel: add(A, qRot(footQ, sub(addScaled(SOLE0, axis, -HALF_FOOT), R.foot))), tip: add(T, qRot(toesQ, sub(addScaled(SOLE0, axis, HALF_FOOT), R.toes))),
    },
  };
}

// ---------- 全体 ----------

const flipIf = (v: Vec3 | undefined): Vec3 | undefined => v && flip(v);
function flipArm(a: Arm): Arm {
  return isReach(a) ? { ...a, grip: flip(a.grip), thumb: flip(a.thumb), elbow: flip(a.elbow), ...(a.palm ? { palm: flip(a.palm) } : {}) }
    : { ...a, upper: flip(a.upper), toward: flip(a.toward) };
}
function flipLeg(l: Leg): Leg {
  if (!isPlant(l)) return { ...l, thigh: flip(l.thigh), ...(l.toward ? { toward: flip(l.toward) } : {}) };
  const o: LegPlant = { ...l, sole: flip(l.sole) };
  for (const k of ['up', 'toe', 'knee'] as const) { const v = flipIf(l[k]); if (v) o[k] = v; }
  return o;
}
const isPair = <T,>(v: Sides<T>): v is { readonly L: T; readonly R: T } => typeof v === 'object' && v !== null && 'L' in v && 'R' in v;
/** 左の値・右の値（右は、左右を入れかえて「左として」書いたもの） */
function split<T>(v: Sides<T>, mirror: (x: T) => T): { L: T; R: T } {
  return isPair(v) ? { L: v.L, R: mirror(v.R) } : { L: v as T, R: v as T };
}

export type SideName = 'L' | 'R';
export interface Rig {
  readonly frame: RigFrame;
  readonly arm: { readonly L: ArmState; readonly R: ArmState };
  readonly leg: { readonly L: LegState; readonly R: LegState };
  /** 関節の、いまの位置 */
  pos(joint: JointName): Vec3;
  /** 関節の、いまの回転（休めの姿勢から） */
  rot(joint: JointName): Quat;
  /** 休めの姿勢で rest にあった点（関節 joint に付いている）の、いまの位置 */
  at(joint: JointName, rest: Vec3): Vec3;
}

const INDEX: ReadonlyMap<JointName, number> = new Map(JOINTS.map((j, i) => [j, i]));
export const jointIndex = (j: JointName): number => INDEX.get(j)!;

export function makeFrame(): RigFrame {
  return { p: new Float32Array(JOINTS.length * 3), q: new Float32Array(JOINTS.length * 4) };
}
/** 休めの姿勢 */
export function restFrame(): RigFrame {
  const f = makeFrame();
  JOINTS.forEach((j, i) => { f.p.set(restOf(j), i * 3); f.q.set(IDENTITY, i * 4); });
  return f;
}

/** 体の置き方から、すべての関節の位置と回転を出す。frame を渡すと、そこに書く（毎回作り直さない） */
export function solve(pose: Pose, frame: RigFrame = makeFrame()): Rig {
  const all = new Map<JointName, Joint>();
  const c = solveTorso(pose);
  for (const j of Object.keys(c) as CenterJoint[]) all.set(j, c[j]);
  const arms = split(pose.arms, flipArm), legs = split(pose.legs, flipLeg), blades = split(pose.blades ?? {}, b => b);
  const mirrored = (j: Joint): Joint => ({ p: flip(j.p), q: qFlip(j.q) });

  const one = (side: SideName): { arm: ArmState; leg: LegState } => {
    const left = side === 'L', chest = left ? c.chest : mirrored(c.chest), pelvis = left ? c.pelvis : mirrored(c.pelvis);
    const a = solveArm(chest, arms[side], blades[side]), l = solveLeg(pelvis, legs[side]);
    for (const [name, j] of Object.entries({ ...a.side, ...l.side }) as [SideJoint, Joint][]) all.set(`${name}${side}`, left ? j : mirrored(j));
    if (left) return { arm: a.state, leg: l.state };
    const goal = isPair(pose.legs) ? pose.legs.R : null;
    return {
      arm: { ...a.state, grip: flip(a.state.grip), thumb: flip(a.state.thumb), palm: flip(a.state.palm) },
      leg: { ...l.state, heel: flip(l.state.heel), tip: flip(l.state.tip), plant: l.state.plant && ((goal && isPlant(goal) ? goal : flipLeg(l.state.plant)) as LegPlant) },
    };
  };
  const L = one('L'), R = one('R');
  JOINTS.forEach((name, i) => { const j = all.get(name)!; frame.p.set(j.p, i * 3); frame.q.set(j.q, i * 4); });
  return {
    frame, arm: { L: L.arm, R: R.arm }, leg: { L: L.leg, R: R.leg },
    pos: j => all.get(j)!.p, rot: j => all.get(j)!.q,
    at: (j, rest) => { const o = all.get(j)!; return add(o.p, qRot(o.q, sub(rest, restOf(j)))); },
  };
}

/** 脚だけを解く（左）。膝・足首の位置から、マシンの腕やパッドを置くのに使う */
export function legOf(t: TorsoSpec, leg: Leg): { hip: Vec3; knee: Vec3; ankle: Vec3; bend: number } {
  const { side, state } = solveLeg(solveTorso(t).pelvis, leg);
  return { hip: side.thigh.p, knee: side.shin.p, ankle: side.foot.p, bend: state.bend };
}
/** 腕だけを解く（左） */
export function armOf(t: TorsoSpec, arm: Arm, blades: Blades = {}): { shoulder: Vec3; elbow: Vec3; wrist: Vec3; state: ArmState } {
  const { side, state } = solveArm(solveTorso(t).chest, arm, blades);
  return { shoulder: side.arm.p, elbow: side.fore.p, wrist: side.hand.p, state };
}
/** 肩（上腕骨の頭）の位置（左）。腕の向き upper に合わせて、肩甲骨が上がった分も入れる */
export function shoulderOf(t: TorsoSpec, upper: Vec3 = [0, -1, 0], blades: Blades = {}): Vec3 {
  return solveArm(solveTorso(t).chest, { upper, bend: 0, toward: Z, turn: 0 }, blades).side.arm.p;
}
