// 腹の種目のフォーム
import type { FormSource } from '../types.ts';

export const ABS: readonly FormSource[] = [
  {
    id: 'crunch', label: 'クランチ', aliases: ['ノーマルクランチ', 'フロアクランチ', '自重クランチ', 'クランチ（自重）', 'ベーシッククランチ'],
    view: { yaw: 70, pitch: 16, zoom: 1 }, tempo: { out: 1.3, hold: 0.5, back: 1.8, rest: 0.3, work: 'out' },
    light: { abs: { spot: 'absUpper' } },
    cues: ['へそをのぞくように、背中を丸める', '肩甲骨が床から離れたら止める', '腰を床に付けたまま、ゆっくり戻す'],
    cueAt: [1, 1, 2, 3],
    mistakes: ['手で頭を引っぱる', '腰から起き上がってしまう'],
    load: () => import('../moves/crunch.ts'),
  },
  {
    id: 'leg-raise', label: 'レッグレイズ', aliases: ['ライイングレッグレイズ', 'フロアレッグレイズ', 'レッグレイズ（床）', 'レッグレイズ（自重）', '足上げ腹筋', '脚上げ腹筋'],
    view: { yaw: 65, pitch: 14, zoom: 0.92 }, tempo: { out: 1.5, hold: 0.3, back: 2.2, rest: 0.4, work: 'out' },
    light: { abs: { spot: 'absLower' } },
    cues: ['腰を、床に押し付けておく', '脚をそろえて、真上まで上げる', '床に付く手前まで、ゆっくり下ろす'],
    cueAt: [1, 2, 2, 3],
    mistakes: ['腰が床から浮いて、反る', '反動をつけて、振り上げる'],
    load: () => import('../moves/leg-raise.ts'),
  },
  {
    id: 'ab-wheel', label: 'アブローラー', aliases: ['腹筋ローラー', 'アブホイール', '膝コロ', 'アブローラー（膝つき）', 'アブローラー（膝コロ）', '腹筋ローラー（膝つき）', 'アブホイールロールアウト', 'アブローラー（膝）'],
    view: { yaw: 65, pitch: 8, zoom: 1 }, tempo: { out: 2.2, hold: 0.3, back: 1.6, rest: 0.5, work: 'back' },
    cues: ['お腹に力を入れ、背中を少し丸める', '腰を反らさず、行ける所まで', '腕ではなく、お腹で引き戻す'],
    cueAt: [1, 2, 2, 3],
    mistakes: ['腰が落ちて、反る', '戻るとき、お尻が先に引ける'],
    load: () => import('../moves/ab-wheel.ts'),
  },
];
