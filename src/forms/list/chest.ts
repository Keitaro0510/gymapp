// 胸の種目のフォーム
import type { FormSource } from '../types.ts';

export const CHEST: readonly FormSource[] = [
  {
    id: 'bench-press', label: 'ベンチプレス', aliases: ['バーベルベンチプレス', 'フラットベンチプレス', 'ベンチ'],
    view: { yaw: 135, pitch: 26, zoom: 0.94 }, tempo: { out: 2, hold: 0.4, back: 1.3, rest: 0.6, work: 'back' },
    cues: ['肩甲骨を寄せて、胸を張る', 'みぞおちの上へ、静かに下ろす', '足で床を押しながら上げる'],
    mistakes: ['肘を真横に開く', 'お尻が台から浮く'],
    load: () => import('../moves/bench-press.ts'),
  },
];
