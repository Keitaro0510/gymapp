// 体の曲がりを確かめる代表の姿勢。見える面を選ぶ計算（build.py）と、確かめる画像（bend.mjs）の両方で使う
import type { Pose } from '../../src/forms/rig.ts';
import { SIZE } from '../../src/forms/rig.ts';

const HIP = SIZE.thigh + SIZE.shin + SIZE.ankle;
const stand = { hips: [0, HIP - 0.002, 0] as const, legs: { sole: [0.1, 0, 0.04] as const } };
const down = { upper: [0.12, -1, 0] as const, bend: 10, toward: [0, 0, 1] as const, turn: 90, close: 0.6 };

export const POSES: Record<string, Pose> = {
  /** 腕を下ろして立つ */
  stand: { ...stand, arms: down },
  /** 真上へ（懸垂のぶら下がり・ショルダープレスの上） */
  overhead: { ...stand, arms: { grip: [0.3, 2.04, 0.02], thumb: [-1, 0, 0], elbow: [1, 0, 0.3] } },
  /** 真上へ、手は肩幅（プルオーバー・フレンチプレスの始め） */
  overheadClose: { ...stand, arms: { grip: [0.12, 2.08, 0.04], thumb: [-1, 0, 0], elbow: [0.4, 0, 1] } },
  /** 頭の後ろで肘を深く曲げる（フレンチプレスの終わり） */
  skull: { ...stand, arms: { upper: [0.12, 1, 0.16], bend: 128, toward: [0, 0, -1], turn: 90 } },
  /** 真横へ（サイドレイズの上） */
  side: { ...stand, arms: { upper: [1, 0.02, 0.16], bend: 14, toward: [0, 0, 1], turn: 160 } },
  /** 前へ押し切る（ベンチプレス・腕立ての上） */
  push: { ...stand, arms: { grip: [0.36, 1.33, 0.55], thumb: [-1, 0, 0], elbow: [1, -0.4, 0] } },
  /** 胸まで下ろす（ベンチプレスの下） */
  chest: { ...stand, arms: { grip: [0.4, 1.26, 0.2], thumb: [-1, 0, 0], elbow: [0.8, -0.6, -0.6] } },
  /** 肘を後ろへ引く（ローイングの終わり） */
  row: { ...stand, blades: { back: 18 }, arms: { upper: [0.35, -0.75, -0.75], bend: 108, toward: [0, 0.3, 1], turn: 90 } },
  /** 肘を曲げきる（カールの上） */
  curl: { ...stand, arms: { upper: [0.12, -1, 0.1], bend: 138, toward: [0, 0, 1], turn: 0 } },
  /** 胸の前で腕を閉じる（フライの終わり） */
  fly: { ...stand, arms: { upper: [-0.28, -0.12, 1], bend: 24, toward: [-1, 0, 0.2], turn: 90 } },
  /** 深いしゃがみ */
  squat: { hips: [0, 0.42, -0.2], lean: 34, spine: 4, neck: -14, arms: { upper: [0.2, 0.02, 1], bend: 12, toward: [0, 1, 0], turn: 90 }, legs: { sole: [0.17, 0, 0.04], out: 24 } },
  /** 股から前に倒れる（デッドリフトの下・ローイングの構え） */
  hinge: { hips: [0, 0.74, -0.24], lean: 68, spine: 6, neck: -22, arms: { grip: [0.3, 0.34, 0.08], thumb: [-1, 0, 0], elbow: [1, 0, -0.3] }, legs: { sole: [0.1, 0, 0.04] } },
  /** 片足を後ろに大きく開く（ランジ） */
  lunge: { hips: [0, 0.5, 0], lean: 6, arms: down, legs: { L: { sole: [0.1, 0, 0.42] }, R: { thigh: [-0.02, -1, -0.32], bend: 72, ankle: -8, toes: 40 } } },
  /** 膝を曲げきり（レッグカールの終わり）、つま先を伸ばしきる（ブルガリアンスクワットの、甲を台にのせた足） */
  curlLeg: { hips: [0, 0.6, 0], arms: down, legs: { thigh: [0.06, -1, 0.02], bend: 125, ankle: -58 } },
  /** 腹を縮める（クランチの上） */
  crunch: { hips: [0, 0.6, 0], lean: -72, spine: 58, neck: 22, arms: { upper: [0.5, 0.2, 1], bend: 138, toward: [-0.4, 1, 0], turn: 60, close: 0.4 }, legs: { thigh: [0.12, 0.66, 1], bend: 96 } },
  /** 肘を曲げて、体を引き上げる（懸垂・ラットプルダウンの引ききり） */
  pullup: { ...stand, spine: -8, neck: -12, blades: { back: 14, up: -4 }, arms: { grip: [0.38, 1.44, 0.13], thumb: [-1, 0, 0], elbow: [0.5, -1, -0.35] } },
  /** 肘を後ろへ曲げて、体を沈める（ディップの下） */
  dip: { ...stand, lean: 16, blades: { up: 10, back: 8 }, arms: { grip: [0.27, 0.99, 0.1], thumb: [0, 0, 1], elbow: [0.25, 0.2, -1] } },
  /** ベンチに寝て、胸まで下ろす（ベンチプレスの下） */
  benchDown: { hips: [0, 0.6, 0], lean: -90, spine: -10, blades: { back: 12 }, arms: { grip: [0.41, 0.83, -0.4], thumb: [-1, 0, 0], elbow: [1, -0.7, 0.5] }, legs: { sole: [0.2, 0, 0.42], out: 20 } },
  /** 床に手をついて、体を沈める（腕立ての下） */
  pushup: { hips: [0, 0.2, 0], lean: 82, spine: -4, neck: -20, blades: { back: 12 }, arms: { grip: [0.36, 0.02, 0.36], thumb: [-1, 0, 0], palm: [0, -1, 0], elbow: [0.7, 0.7, -0.7], close: 0, r: 0 }, legs: { thigh: [0.02, -0.12, -1], bend: 4, ankle: 10, toes: 50 } },
  /** 肩を台にのせて、腰を持ち上げる（ヒップスラストの上） */
  thrust: { hips: [0, 0.47, 0], lean: -92, spine: 6, neck: 24, arms: { upper: [0.5, -0.35, 1], bend: 40, toward: [-0.3, 1, 0], turn: 90 }, legs: { sole: [0.15, 0, 0.45], out: 16 } },
  /** 片足を大きく前へ踏み込んで沈む（ランジ・ブルガリアンスクワットの下） */
  split: { hips: [0, 0.47, 0], lean: 24, arms: down, legs: { L: { sole: [0.09, 0, 0.36], out: 6 }, R: { thigh: [-0.08, -1, -0.5], bend: 92, ankle: 4, toes: 40 } } },
  /** 膝が胸に近い（レッグプレスの下） */
  press: { hips: [0, 0.4, 0], lean: -48, spine: 12, neck: 12, arms: { upper: [0.35, -1, 0.3], bend: 30, toward: [0, 0.4, 1], turn: 90 }, legs: { sole: [0.17, 0.72, 0.42], out: 16, up: [0, -0.5, -0.86], toe: [0, 0.86, -0.5], moving: true } },
  /** 背中を反らす */
  arch: { ...stand, hips: [0, HIP - 0.004, 0.02], lean: -8, spine: -26, neck: -20, arms: down },
};
