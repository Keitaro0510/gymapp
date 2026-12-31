// 関節の角度を、整形外科の測り方に近い言い方で出す（three を読まない）。確かめ（check.ts）と、姿勢の表（tools/forms/check.mjs）が使う。
// 角度は度。左右とも同じ言い方の値になる（右は、左右を入れかえて左として測る）
import { REST_AXES, REST_LEFT } from './skeleton.ts';
import type { JointName, Quat, SideJoint, Vec3 } from './skeleton.ts';
import { across, add, angleBetween, clamp, cross, dot, flip, norm, qAxis, qBetween, qFlip, qInv, qMul, qRot, qTwist, scale, sub, DEG } from './math.ts';
import { REST_OUT, shoulderLift } from './rig.ts';
import type { Rig, SideName } from './rig.ts';

export interface ArmAngles {
  /** 上腕を胴から上げた角度（0 = 真下、90 = 水平、180 = 真上） */
  raise: number;
  /** 上腕が、胴の真横の面より後ろへ出た角度（前にあれば−） */
  behind: number;
  /** 上腕が、胴の真ん中の面をこえて内へ入った角度（外にあれば−） */
  across: number;
  /** 上腕のひねり。その上げ方でいちばん楽な向きから、外へ＋・内へ− */
  twist: number;
  /** 肩甲骨: すくめる＋（腕を上げると自動で上がる分は入れない）・後ろへ寄せる＋ */
  bladeUp: number;
  bladeBack: number;
  /** 肘の曲げ（0 = まっすぐ） */
  elbow: number;
  /** 前腕のひねり（0 = 手のひら上のカール、90 = 縦、180 = 内へいっぱい） */
  turn: number;
  /** 手首: 手の甲の側へ反る＋・小指の側へ傾く＋ */
  wrist: number;
  wristSide: number;
}
export interface LegAngles {
  /** 股関節: 前へ曲げる＋（後ろへ−）・外へ開く＋・外へひねる＋ */
  hip: number;
  hipOpen: number;
  hipTwist: number;
  knee: number;
  /** 足首: つま先を上げる＋（伸ばす−）・足の裏が外を向く＋（内−）・つま先が膝より外を向く＋（内−） */
  ankle: number;
  footRoll: number;
  footTwist: number;
}
export interface TrunkAngles {
  /** 胴の傾き（左右の股関節の真ん中 → 胸の、肩の高さの所。肩甲骨を動かしても変わらない）。0 = まっすぐ立つ、90 = うつ伏せ、−90 = あおむけ */
  lean: number;
  /** 背骨: 丸める＋・左へ曲げる＋・左へひねる＋ */
  spine: number;
  side: number;
  twist: number;
  /** 首: あごを引く＋・左へ傾ける＋・左を向く＋ */
  neck: number;
  neckSide: number;
  look: number;
}
export interface Angles { trunk: TrunkAngles; arm: Record<SideName, ArmAngles>; leg: Record<SideName, LegAngles> }

const asin = (x: number): number => Math.asin(clamp(x, -1, 1)) / DEG;
const atan2 = (y: number, x: number): number => Math.atan2(y, x) / DEG;
const FLEX: Vec3 = scale(norm(REST_AXES.elbow), -1);
/** 手の軸（rig.ts と同じく、親指の側をもとに、直角にそろえる） */
const THUMB = norm(REST_AXES.handAcross), FINGERS = across(REST_AXES.handAlong, THUMB)!, PALM = cross(FINGERS, THUMB);
const ARM0 = norm(sub(REST_LEFT.fore, REST_LEFT.arm)), BEND0 = norm(cross(FLEX, ARM0));
const THIGH0 = norm(sub(REST_LEFT.shin, REST_LEFT.thigh));
const TOE0: Vec3 = [Math.sin(REST_OUT * DEG), 0, Math.cos(REST_OUT * DEG)], OUT0: Vec3 = [TOE0[2], 0, -TOE0[0]];

/**
 * 上腕が h（胴から見た向き）にあるときの、いちばん楽な「肘を曲げると手が行く方」。
 * 斜め前に水平に上げた所（H0）を基準に、そこからの最短の回転で運び、標準の可動域の真ん中に合わせてずらす。真ん中から ±80 が、標準の可動域:
 * 腕を下ろして 外60・内80、真横に上げて 外90・内70（日本整形外科学会ほか）。前に上げると外寄り、後ろへ引くと内寄り、真上では手が頭の後ろへ回る寄り
 */
function easyBend(h: Vec3): Vec3 {
  const shift = -25 * h[0] ** 2 + (h[2] > 0 ? 25 : -90) * h[2] ** 2 + 45 * Math.max(0, h[1]) ** 2;
  return qRot(qAxis(h, -shift), qRot(qBetween(H0, h), C0));
}
const H0 = norm([1, 0, 1]), C0 = add(scale(norm([-1, 0, 1]), Math.cos(36 * DEG)), [0, Math.sin(36 * DEG), 0]);

/** 背骨と首の、合わせた回転を、前・横・ひねりに分ける（rig.ts の曲げる順と同じ） */
function bends(q: Quat): [number, number, number] {
  const x = qRot(q, [1, 0, 0]), y = qRot(q, [0, 1, 0]), z = qRot(q, [0, 0, 1]);
  return [asin(-z[1]), atan2(-x[1], y[1]), atan2(z[0], z[2])];
}

export function anglesOf(rig: Rig): Angles {
  const side = (s: SideName): { arm: ArmAngles; leg: LegAngles } => {
    const left = s === 'L', pos = (j: SideJoint): Vec3 => { const p = rig.pos(`${j}${s}`); return left ? p : flip(p); };
    const rot = (j: JointName): Quat => (left ? rig.rot(j) : qFlip(rig.rot(j))), of = (j: SideJoint): Quat => rot(`${j}${s}`);
    const from = (a: Quat, b: Quat): Quat => qMul(qInv(a), b);
    const chest = rot('chest'), arm = from(chest, of('arm')), h = qRot(arm, ARM0), bend = qRot(arm, BEND0), easy = easyBend(h);
    const blade = from(chest, of('clav')), tip = qRot(blade, sub(REST_LEFT.arm, REST_LEFT.clav)), tip0 = sub(REST_LEFT.arm, REST_LEFT.clav);
    const fore = qRot(qInv(of('hand')), norm(sub(pos('hand'), pos('fore')))); // 前腕の向きを、手の座標で見る
    const along = dot(fore, FINGERS), palm = dot(fore, PALM), thumb = dot(fore, THUMB);
    const thigh = from(rot('pelvis'), of('thigh')), t = qRot(thigh, THIGH0);
    const up = qRot(qInv(of('foot')), norm(sub(pos('shin'), pos('foot')))); // すねの向きを、足の座標で見る
    return {
      arm: {
        raise: angleBetween(h, [0, -1, 0]), behind: asin(-h[2]), across: asin(-h[0]), twist: atan2(-dot(cross(easy, bend), h), dot(easy, bend)),
        bladeUp: asin(norm(tip)[1]) - asin(norm(tip0)[1]) - shoulderLift(angleBetween(h, [0, -1, 0])), bladeBack: atan2(tip0[2], tip0[0]) - atan2(tip[2], tip[0]),
        elbow: rig.arm[s].bend, turn: rig.arm[s].turn, wrist: atan2(palm, along), wristSide: asin(thumb),
      },
      leg: {
        hip: atan2(t[2], -t[1]), hipOpen: asin(t[0]), hipTwist: -qTwist(thigh, THIGH0), knee: rig.leg[s].bend,
        ankle: atan2(dot(up, TOE0), up[1]), footRoll: asin(dot(up, OUT0)), footTwist: qTwist(from(of('shin'), of('foot')), [0, 1, 0]) + REST_OUT,
      },
    };
  };
  const L = side('L'), R = side('R'), pelvis = rig.rot('pelvis'), chest = rig.rot('chest');
  const [spine, tilt, twist] = bends(qMul(qInv(pelvis), chest)), [neck, neckSide, look] = bends(qMul(qInv(chest), rig.rot('head')));
  const hips = sub(rig.pos('thighL'), rig.pos('thighR')), line = sub(rig.at('chest', [0, REST_LEFT.arm[1], REST_LEFT.arm[2]]), rig.pos('pelvis'));
  const front = norm(cross([hips[0], 0, hips[2]], [0, 1, 0]));
  return { trunk: { lean: atan2(dot(line, front), line[1]), spine, side: tilt, twist, neck, neckSide, look }, arm: { L: L.arm, R: R.arm }, leg: { L: L.leg, R: R.leg } };
}
