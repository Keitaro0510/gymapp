// コーチの計算（src/coach/）と画面の間の約束。ここには型だけを置く。
// 計算は端末の中で行い、DOM にも通信にも触れない純粋な関数にする（設計書の6章）
import type { Muscle, Parts } from '../muscles.ts';
import type { SetEntry } from '../types.ts';

/** トレーニングの目的（設定で変える。最初は muscle） */
export type Goal = 'muscle' | 'strength' | 'tone';

/** 種目の種類。compound = 大きい種目（複合）、isolation = 単関節、small = 小さい部位 */
export type ExerciseKind = 'compound' | 'isolation' | 'small';
export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'bodyweight';

export interface RepRange { lo: number; hi: number }

export interface ExerciseTraits {
  kind: ExerciseKind;
  equipment: Equipment;
  /** 重さの刻み（kg） */
  step: number;
}

/** ある種目の、1日分（端末の日付。同じ日に2回やったら、まとめて1日） */
export interface ExerciseDay {
  date: Date;
  /** 入力した順 */
  sets: SetEntry[];
  /** その日の最高の重さ */
  topKg: number;
  /** 最高の重さの 80% 以上のセット（ウォームアップを除いた、本番のセット） */
  working: SetEntry[];
  /** 本番のセットの、推定1RM の最大。出せない日（自重・13回以上だけ）は null */
  e1rm: number | null;
  medianReps: number;
  /** 付けた RPE の中央値。1つもなければ null */
  medianRpe: number | null;
}

export type PlateauStatus =
  | 'insufficient'  // 記録が足りない（8回に満たない・しばらくやっていない）
  | 'incomparable'  // 回数の帯が大きく変わっていて、比べられない
  | 'progress'      // 伸びている
  | 'steady'        // どちらとも言えない
  | 'candidate'     // 横ばいかもしれない（1回目。画面では知らせない）
  | 'plateau'       // 横ばい（2回続いた）
  | 'decline';      // 下がっている（2回続いた）

export type PlateauReason = 'frequency' | 'sets' | 'effort' | 'volume' | 'room' | 'variation';

export interface PlateauResult {
  exercise: string;
  status: PlateauStatus;
  /** 判定に使った回数（最大8） */
  sessions: number;
  /** 判定に使った期間の日数 */
  spanDays: number;
  /** 直近4回・その前の4回の、推定1RM の最大 */
  recentBest: number | null;
  previousBest: number | null;
  /** 直近4回の最高の重さ */
  topKg: number | null;
  /** 1回あたりの伸び（%） */
  slopePct: number | null;
  reason: PlateauReason | null;
  /** 画面の見出し（例: 「3週間 65kg のまま」）。知らせることがなければ null */
  headline: string | null;
  /** そう言える理由（例: 「間隔が平均4日から9日に空いています」） */
  detail: string | null;
  /** 次にやってみること（例: 「8〜12回の帯を、4週間ためす」）。重さを落とす案は出さない */
  advice: string | null;
}

/** 次のトレーニングの重さと回数 */
export interface NextTarget {
  /** 0 は自重 */
  kg: number;
  reps: number;
  /** 帯の上限。ここまで全セットできたら、次は重くする */
  repsHi: number;
  sets: number;
  change: 'up' | 'same' | 'down' | 'first';
  /** 1行の理由（例: 「前回 47.5kg を全部10回できたので +2.5kg」） */
  reason: string;
}

export type RecoveryStage =
  | 'just'        // 直後
  | 'recovering'  // 回復中
  | 'ready'       // 目安の時間を過ぎた
  | 'none';       // 記録がない

export interface MuscleRecovery {
  muscle: Muscle;
  stage: RecoveryStage;
  /** 最後に、主か補助で使った日時 */
  lastAt: Date | null;
  /** 目安の時間を過ぎるまでの残り（時間）。過ぎていれば 0 */
  hoursLeft: number;
  /** 0（直後）〜1（目安の時間を過ぎた）。記録がなければ 1 */
  progress: number;
}

export type VolumeBand = 'low' | 'maintain' | 'range' | 'high';
export interface MuscleSets {
  muscle: Muscle;
  /** 主の部位1・補助0.5 で数えたセット数 */
  sets: number;
  band: VolumeBand;
}

export type MenuPart = 'chest' | 'back' | 'legs' | 'shoulders' | 'arms' | 'abs';
export type MenuTarget = 'auto' | MenuPart;

export interface MenuItem {
  ex: string;
  sets: number;
  kg: number;
  reps: number;
  repsHi: number;
  restSec: number;
  reason: string;
  change: NextTarget['change'];
  /** 見積もりの秒数（準備・動作・休憩） */
  seconds: number;
}
export interface Menu {
  part: MenuPart;
  /** 選んだ時間（分） */
  minutes: number;
  /** 見積もり（分） */
  estMinutes: number;
  items: MenuItem[];
  /** この部位にした理由（例: 「6日あいた背中にしました」） */
  why: string;
}

/** 推定1RM の更新は知らせない（Issue #6: 実際に上がったわけではない推定値はいらない） */
export type RecordKind = 'weight' | 'reps';
export interface NewRecord {
  kind: RecordKind;
  ex: string;
  value: number;
  previous: number;
  /** 例: 「最高重量 65kg（+2.5kg）」 */
  text: string;
}

/** 部位ごとの濃さ 0〜1（アバター・静止画の体に渡す形） */
export type Levels = Partial<Record<Muscle, number>>;

export type PartsByName = ReadonlyMap<string, Parts>;
