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
  {
    id: 'incline-smith-press', label: 'スミスインクラインプレス',
    aliases: ['スミスマシンインクラインプレス', 'インクラインスミスプレス', 'スミスインクラインベンチプレス', 'インクラインスミスベンチプレス', 'スミスマシンインクラインベンチプレス', 'スミスインクライン', 'インクラインスミス'],
    view: { yaw: 50, pitch: 12, zoom: 1 }, tempo: { out: 2, hold: 0.3, back: 1.5, rest: 0.5, work: 'back' },
    cues: ['胸を張り、肩甲骨を下げて寄せる', 'バーは、鎖骨の少し下へ下ろす', '前腕を立てたまま、真上へ押す'],
    mistakes: ['肘を真横に開いて下ろす', '腰を反らせて、お尻が浮く'],
    load: () => import('../moves/incline-smith-press.ts'),
  },
];
