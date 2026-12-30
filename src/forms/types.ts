// 種目のフォームの、画面と動きの間の約束（計画のタスク12・13）
import type { MenuPart } from '../coach/types.ts';
import type { Muscle } from '../muscles.ts';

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

export interface FormInfo {
  id: string;
  /** 一覧に出す名前 */
  label: string;
  part: MenuPart;
  primary: Muscle;
  secondary: readonly Muscle[];
  view: FormView;
  tempo: FormTempo;
  /** コツ（3つ。1つ25字まで） */
  cues: readonly [string, string, string];
  /** よくある間違い（1〜2つ。1つ25字まで） */
  mistakes: readonly string[];
}
