// 腹の種目のフォーム
import type { FormSource } from '../types.ts';

export const ABS: readonly FormSource[] = [
  {
    id: 'crunch', label: 'クランチ', aliases: ['ノーマルクランチ', 'フロアクランチ', '自重クランチ', 'クランチ（自重）', 'ベーシッククランチ'],
    view: { yaw: 70, pitch: 16, zoom: 1 }, tempo: { out: 1.3, hold: 0.5, back: 1.8, rest: 0.3, work: 'out' },
    cues: ['へそをのぞくように、背中を丸める', '肩甲骨が床から離れたら止める', '腰は、床に付けたまま'],
    mistakes: ['手で頭を引っぱる', '腰から起き上がってしまう'],
    load: () => import('../moves/crunch.ts'),
  },
];
