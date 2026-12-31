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
];
