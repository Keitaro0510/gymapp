// 胸の種目のフォーム
import type { FormSource } from '../types.ts';

export const CHEST: readonly FormSource[] = [
  {
    id: 'bench-press', label: 'ベンチプレス', aliases: ['バーベルベンチプレス', 'フラットベンチプレス', 'ベンチ', 'ベンチプレス（バーベル）', 'フラットバーベルベンチプレス'],
    view: { yaw: 122, pitch: 17, zoom: 0.94 }, tempo: { out: 2, hold: 0.4, back: 1.3, rest: 0.6, work: 'back' },
    cues: ['肩甲骨を寄せて、胸を張る', 'みぞおちの少し上へ、静かに下ろす', '足で床を押しながら上げる'],
    mistakes: ['肘を真横に開く', 'お尻が台から浮く'],
    load: () => import('../moves/bench-press.ts'),
  },
  {
    id: 'incline-smith-press', label: 'スミスインクラインプレス',
    aliases: ['スミスマシンインクラインプレス', 'インクラインスミスプレス', 'スミスインクラインベンチプレス', 'インクラインスミスベンチプレス', 'スミスマシンインクラインベンチプレス', 'スミスインクライン', 'インクラインスミス', 'インクラインプレス（スミス）', 'インクラインプレス（スミスマシン）', 'インクラインベンチプレス（スミス）', 'インクラインベンチプレス（スミスマシン）'],
    view: { yaw: 40, pitch: 26, zoom: 0.95 }, tempo: { out: 2, hold: 0.3, back: 1.5, rest: 0.5, work: 'back' },
    light: { chest: { spot: 'chestUpper' } },
    cues: ['胸を張り、肩甲骨を下げて寄せる', 'バーは、鎖骨の少し下へ下ろす', '前腕を立てたまま、真上へ押す'],
    mistakes: ['肘を真横に開いて下ろす', '腰を反らせて、お尻が浮く'],
    load: () => import('../moves/incline-smith-press.ts'),
  },
  {
    id: 'chest-press', label: 'チェストプレス', aliases: ['チェストプレスマシン', 'マシンチェストプレス', 'シーテッドチェストプレス', 'チェストプレス（マシン）'],
    view: { yaw: 55, pitch: 10, zoom: 1 }, tempo: { out: 1.3, hold: 0.3, back: 2, rest: 0.3, work: 'out' },
    cues: ['握りが、胸の真ん中に来る高さに座る', '背中を背もたれに付けたまま押す', '肘は、伸ばしきる手前で止める'],
    mistakes: ['押すときに、肩が前へ出る', '肘が、肩の高さまで上がる'],
    load: () => import('../moves/chest-press.ts'),
  },
  {
    id: 'pec-deck-fly', label: 'ペックデックフライ',
    aliases: ['ペックデック', 'ペックデックマシン', 'ペックフライ', 'ペックデッキ', 'ペクトラルフライ', 'ペクトラルフライマシン', 'バタフライマシン', 'マシンフライ', 'チェストフライマシン', 'マシンチェストフライ', 'ペックフライマシン', 'チェストフライ（マシン）', 'ペックデックフライ（マシン）'],
    view: { yaw: 25, pitch: 20, zoom: 1 }, tempo: { out: 1.3, hold: 0.5, back: 2, rest: 0.3, work: 'out' },
    cues: ['肘は軽く曲げたまま、角度を保つ', '大きな木を抱えるように閉じる', '胸を張り、肩を下げておく'],
    mistakes: ['肘を曲げ伸ばしして押す', '開きすぎて、肩が前へ出る'],
    load: () => import('../moves/pec-deck-fly.ts'),
  },
  {
    id: 'chest-dip', label: 'チェストディップ', aliases: ['ディップス', 'ディップ', 'チェストディップス', 'パラレルバーディップス', 'バーディップス', '平行棒ディップス', 'ディッピング', '自重ディップス', '加重ディップス', 'ディップス（自重）', 'ディップス（加重）'],
    view: { yaw: 30, pitch: 11, zoom: 0.94 }, tempo: { out: 2, hold: 0.3, back: 1.4, rest: 0.5, work: 'back' },
    light: { chest: { spot: 'chestLower' } },
    cues: ['胸を張り、体を少し前へ倒す', '肘は、斜め後ろへ曲げる', '上腕が床と平行になったら上げる'],
    mistakes: ['肩をすくめたまま、深く沈む', '脚を振って、反動で上げる'],
    load: () => import('../moves/chest-dip.ts'),
  },
  {
    id: 'dumbbell-bench-press', label: 'ダンベルベンチプレス',
    aliases: ['ダンベルプレス', 'フラットダンベルプレス', 'フラットダンベルベンチプレス', 'ダンベルフラットプレス', 'DBベンチプレス', 'DBプレス', 'ダンベルチェストプレス', 'ベンチプレス（ダンベル）', 'チェストプレス（ダンベル）', 'ダンベルベンチ'],
    view: { yaw: 122, pitch: 17, zoom: 0.96 }, tempo: { out: 2, hold: 0.3, back: 1.4, rest: 0.5, work: 'back' },
    cues: ['肩甲骨を寄せて、胸を張る', '前腕を立てたまま、胸の横へ', '弧を描いて、肩の上へ押し上げる'],
    mistakes: ['肘を真横に開いて下ろす', '上でダンベルをぶつける'],
    load: () => import('../moves/dumbbell-bench-press.ts'),
  },
  {
    id: 'dumbbell-fly', label: 'ダンベルフライ', aliases: ['ダンベルチェストフライ', 'フラットダンベルフライ', 'フラットフライ', 'DBフライ', 'ダンベルフライズ', 'ライイングダンベルフライ', 'チェストフライ（ダンベル）'],
    view: { yaw: 122, pitch: 17, zoom: 0.96 }, tempo: { out: 2.2, hold: 0.3, back: 1.5, rest: 0.5, work: 'back' },
    cues: ['肘は軽く曲げて、角度を固める', '大きな弧を描いて、横へ開く', '腕が床と平行になったら戻す'],
    mistakes: ['肘を曲げ伸ばしして、プレスになる', '深く下ろしすぎる'],
    load: () => import('../moves/dumbbell-fly.ts'),
  },
];
