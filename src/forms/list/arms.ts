// 腕の種目のフォーム
import type { FormSource } from '../types.ts';

export const ARMS: readonly FormSource[] = [
  {
    id: 'dumbbell-curl', label: 'ダンベルカール', aliases: ['ダンベルアームカール', 'アームカール', 'スタンディングダンベルカール', 'アームカール（ダンベル）', 'カール（ダンベル）', 'ダンベルバイセップスカール'],
    view: { yaw: 32, pitch: 10, zoom: 1 }, tempo: { out: 1.2, hold: 0.4, back: 1.8, rest: 0.4, work: 'out' },
    cues: ['肘を、体の横から動かさない', '手のひらを上へ回しながら、上げる', '下ろすときも、ゆっくり'],
    cueAt: [1, 2, 2, 3],
    mistakes: ['体を反らして、反動で上げる', '肘が前に出る'],
    load: () => import('../moves/dumbbell-curl.ts'),
  },
  {
    id: 'hammer-curl', label: 'ハンマーカール', aliases: ['ダンベルハンマーカール', 'ハンマーアームカール', 'スタンディングハンマーカール', 'ハンマーカール（ダンベル）'],
    view: { yaw: 40, pitch: 8, zoom: 1 }, tempo: { out: 1.2, hold: 0.4, back: 1.8, rest: 0.4, work: 'out' },
    light: { forearm: { sides: [1.7, 1.7], spot: 'brachioradialis' } },
    cues: ['手のひらは、ずっと向かい合わせ', '親指の側から、肩へ近づける', '肘は体の横のまま、ゆっくり下ろす'],
    cueAt: [1, 2, 2, 3],
    mistakes: ['体を反らして、反動で上げる', '途中で手のひらが上を向く'],
    load: () => import('../moves/hammer-curl.ts'),
  },
  {
    id: 'ez-bar-curl', label: 'EZバーカール', aliases: ['EZカール', 'EZバーベルカール', 'イージーバーカール', 'EZバーアームカール', 'Wバーカール', 'アームカール（EZバー）', 'カール（EZバー）'],
    view: { yaw: 35, pitch: 8, zoom: 1 }, tempo: { out: 1.3, hold: 0.4, back: 1.9, rest: 0.4, work: 'out' },
    cues: ['バーの斜めの所を、深く握る', '肘を体の横に置いて、巻き上げる', '太ももの前まで、ゆっくり下ろす'],
    cueAt: [1, 2, 2, 3],
    mistakes: ['肘が外へ開く', '腰を反らして、反動で上げる'],
    load: () => import('../moves/ez-bar-curl.ts'),
  },
  {
    id: 'barbell-curl', label: 'バーベルカール', aliases: ['バーベルアームカール', 'スタンディングバーベルカール', 'バーベルバイセップスカール', 'バイセップスカール（バーベル）', 'ストレートバーカール', 'アームカール（バーベル）', 'カール（バーベル）'],
    view: { yaw: 35, pitch: 8, zoom: 1 }, tempo: { out: 1.3, hold: 0.4, back: 1.9, rest: 0.4, work: 'out' },
    cues: ['手首はまっすぐのまま', '肘を体の横に止めて、巻き上げる', '太ももの前まで、ゆっくり下ろす'],
    cueAt: [1, 2, 2, 3],
    mistakes: ['体を後ろへ反らして上げる', '肘が前へ流れる'],
    load: () => import('../moves/barbell-curl.ts'),
  },
  {
    id: 'triceps-pushdown', label: 'トライセプスプレスダウン', aliases: ['プレスダウン', 'トライセップスプレスダウン', 'トライセプスプッシュダウン', 'トライセップスプッシュダウン', 'プッシュダウン', 'ケーブルプレスダウン', 'ケーブルプッシュダウン', 'ケーブルトライセプスプレスダウン', 'プレスダウン（ケーブル）', 'トライセプスプレスダウン（ケーブル）', 'トライセプスプッシュダウン（ケーブル）'],
    view: { yaw: 110, pitch: 8, zoom: 1 }, tempo: { out: 1.2, hold: 0.4, back: 1.8, rest: 0.3, work: 'out' },
    cues: ['肘を体の横に付けて、動かさない', '太ももの前まで、押し切る', '前腕が水平より上まで、ゆっくり戻す'],
    cueAt: [1, 2, 2, 3],
    mistakes: ['肘が前後に動く', '肩が上がり、体重で押す'],
    load: () => import('../moves/triceps-pushdown.ts'),
  },
  {
    id: 'skull-crusher', label: 'スカルクラッシャー', aliases: ['ライイングトライセプスエクステンション', 'ライイングトライセップスエクステンション', 'EZバースカルクラッシャー', 'スカルクラッシャー（EZバー）', 'ライイングトライセプスエクステンション（EZバー）', 'ライイングエクステンション'],
    view: { yaw: 66, pitch: 10, zoom: 1 }, tempo: { out: 2, hold: 0.3, back: 1.4, rest: 0.5, work: 'back' },
    cues: ['上腕は立てたまま、肘だけを曲げる', '頭の少し後ろへ、ゆっくり下ろす', '肘を開かず、天井へ向けて伸ばす'],
    cueAt: [1, 2, 2, 3],
    mistakes: ['肘が外へ開く', '上腕ごと、前後に動く'],
    load: () => import('../moves/skull-crusher.ts'),
  },
];
