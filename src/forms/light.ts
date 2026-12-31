// 部位の光を、その部位のどこに当てるか（three を読まない）。
// 部位（src/muscles.ts）は大まかに分けただけなので、種目によっては、そのうちの一部しか働かない。
// 例: 肩のプレスで働く胸は鎖骨のすぐ下だけ。ロウの僧帽筋は肩甲骨の間で、首の横が光ると、肩をすくめる種目に見える
import type { Muscle } from '../muscles.ts';
import type { Vec3 } from './skeleton.ts';

export type Spot = 'collar' | 'chestUpper' | 'chestLower' | 'trapUpper' | 'trapMiddle' | 'absLower' | 'absUpper' | 'brachioradialis' | 'deltSide';
export interface Aim {
  /** 左・右それぞれの、強さの倍率（省くと 1）。片手・片脚の種目で、休んでいる側を弱める */
  sides?: readonly [left: number, right: number];
  /** 部位の中の、よく働く所（省くと、部位の全体） */
  spot?: Spot;
}
/** 種目ごとの当て方。書かない部位は、左右同じに、部位の全体が光る */
export type Aims = Partial<Record<Muscle, Aim>>;

/** at = 真ん中（休めの姿勢の W。右半身。左は鏡）、size = 広がり（m）、rest = 真ん中から遠い所に残す明るさ（真ん中は 1.3、部位の全体が光るときは 0.58） */
interface Place { at: Vec3; size: Vec3; rest: number }
/** 体のデータの、筋肉1つずつの場所から決めた */
export const SPOTS: Readonly<Record<Spot, Place>> = {
  /** 大胸筋の、鎖骨から始まる所だけ（肩のプレス） */
  collar: { at: [-0.094, 1.392, 0.052], size: [0.055, 0.026, 0.045], rest: 0.12 },
  /** 大胸筋の全体が弱く、上のほうほど明るい（インクラインプレス。上だけを光らせると、バーと手に隠れて、首の横が光って見える） */
  chestUpper: { at: [-0.085, 1.325, 0.09], size: [0.075, 0.08, 0.06], rest: 0.56 },
  /** 大胸筋の下のほう（ディップ） */
  chestLower: { at: [-0.085, 1.272, 0.11], size: [0.06, 0.042, 0.05], rest: 0.42 },
  /** 僧帽筋の上部（首の横から肩の先。腕を横や上へ上げる種目） */
  trapUpper: { at: [-0.06, 1.445, -0.045], size: [0.06, 0.036, 0.045], rest: 0.08 },
  /** 僧帽筋の中部・下部と菱形筋（肩甲骨の間。引く種目） */
  trapMiddle: { at: [-0.045, 1.295, -0.085], size: [0.055, 0.062, 0.045], rest: 0.06 },
  /** 腹の、まん中から下（脚を上げる種目。これより下へ置くと、上げた脚の付け根のきわがいちばん明るくなり、股が光って見える） */
  absLower: { at: [-0.035, 1.09, 0.11], size: [0.07, 0.1, 0.06], rest: 0.4 },
  /** 腹の上のほう（背中を丸める種目） */
  absUpper: { at: [-0.035, 1.135, 0.11], size: [0.07, 0.075, 0.06], rest: 0.42 },
  /** 腕橈骨筋（肘の上から、親指の側へ走る。手のひらを向かい合わせるカール） */
  brachioradialis: { at: [-0.256, 1.08, 0.016], size: [0.02, 0.085, 0.022], rest: 0.16 },
  /** 三角筋の横の全体（肩のプレス。前から見えるのは前のふちだけなので、ふちまで同じ強さで光らせる） */
  deltSide: { at: [-0.205, 1.362, 0], size: [0.05, 0.1, 0.05], rest: 1 },
};
