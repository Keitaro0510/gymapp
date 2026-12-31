// 腕の種目のフォーム
import type { FormSource } from '../types.ts';

export const ARMS: readonly FormSource[] = [
  {
    id: 'dumbbell-curl', label: 'ダンベルカール', aliases: ['ダンベルアームカール', 'アームカール', 'スタンディングダンベルカール'],
    view: { yaw: 32, pitch: 10, zoom: 1 }, tempo: { out: 1.2, hold: 0.4, back: 1.8, rest: 0.4, work: 'out' },
    cues: ['肘を、体の横から動かさない', '手のひらを上へ回しながら', '下ろすときも、ゆっくり'],
    mistakes: ['体を反らして、反動で上げる', '肘が前に出る'],
    load: () => import('../moves/dumbbell-curl.ts'),
  },
  {
    id: 'hammer-curl', label: 'ハンマーカール', aliases: ['ダンベルハンマーカール', 'ハンマーアームカール', 'スタンディングハンマーカール'],
    view: { yaw: 40, pitch: 8, zoom: 1 }, tempo: { out: 1.2, hold: 0.4, back: 1.8, rest: 0.4, work: 'out' },
    cues: ['手のひらは、ずっと向かい合わせ', '肘を、体の横から動かさない', '親指の側から、肩へ近づける'],
    mistakes: ['体を反らして、反動で上げる', '途中で手のひらが上を向く'],
    load: () => import('../moves/hammer-curl.ts'),
  },
];
