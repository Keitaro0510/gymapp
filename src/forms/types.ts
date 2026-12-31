// 種目のフォームの、画面と動きの間の約束（計画のタスク12・13）
import type { MenuPart } from '../coach/types.ts';
import type { Muscle } from '../muscles.ts';
import type { Aims } from './light.ts';
import type { Motion } from './motion.ts';

/** 1回の動きの、時間の割りふり（秒）。始めの姿勢 → 終わりの姿勢（out）→ 止める（hold）→ 戻る（back）→ 止める（rest） */
export interface FormTempo {
  out: number;
  hold: number;
  back: number;
  rest: number;
  /** 力を出すのは、行き（out）か、戻り（back）か。部位は、力を出す間に強く光る（例: ベンチプレスは、下ろすのが out、押すのが back） */
  work: 'out' | 'back';
}

/** 見る向き。yaw 0 は体の正面、＋で本人の左側へ回り込む（度）。pitch は見下ろす角度（度）。zoom は 1 が全身、大きいほど近い */
export interface FormView {
  yaw: number;
  pitch: number;
  zoom: number;
}

/** コツの番号（上から 1・2・3）。0 は、どれも光らせない */
export type CueNo = 0 | 1 | 2 | 3;

export interface FormInfo {
  id: string;
  /** 一覧に出す名前 */
  label: string;
  part: MenuPart;
  primary: Muscle;
  secondary: readonly Muscle[];
  /** 部位の光の当て方。書かない部位は、左右同じに、部位の全体が光る */
  light?: Aims;
  view: FormView;
  tempo: FormTempo;
  /** コツ（3つ。1つ17字まで。体が動く順に並べる） */
  cues: readonly [string, string, string];
  /**
   * 1回の動きの中で光らせるコツの番号。順に、始め・行き・終わり・戻り（motion.ts の stepOf）。合うコツがない場面は 0。
   * 体がしていることと食いちがうコツを光らせない。光は上から下へ進み、3つとも1度は光る
   */
  cueAt: readonly [CueNo, CueNo, CueNo, CueNo];
  /** よくある間違い（1〜2つ。1つ25字まで） */
  mistakes: readonly string[];
}

/**
 * 種目1つ分を、書く側の形（src/forms/list/<部位>.ts に並べる）。
 * 部位（part・primary・secondary）は、名前（label）から DEFAULT_PARTS（src/muscles.ts）で決まるので書かない
 */
export interface FormSource extends Omit<FormInfo, 'part' | 'primary' | 'secondary'> {
  /** 同じ動きの、別の呼び方。全角と半角・大文字と小文字・空白・中黒の違いは、書かなくても当たる */
  aliases: readonly string[];
  /** 動き（moves/<id>.ts）。フォームを開いたときだけ読む */
  load(): Promise<{ at: Motion }>;
}
