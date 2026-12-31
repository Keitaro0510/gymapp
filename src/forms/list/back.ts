// 背中の種目のフォーム
import type { FormSource } from '../types.ts';

export const BACK: readonly FormSource[] = [
  {
    id: 'lat-pulldown', label: 'ラットプルダウン', aliases: ['プルダウン', 'ラットプル', 'フロントプルダウン'],
    view: { yaw: 145, pitch: 12, zoom: 1 }, tempo: { out: 1.3, hold: 0.5, back: 2, rest: 0.4, work: 'out' },
    cues: ['肩を下げてから、引き始める', '肘を、わきへ引き下ろす', '胸を張って、鎖骨の下まで'],
    mistakes: ['体を倒して、反動で引く', 'バーを首の後ろに下ろす'],
    load: () => import('../moves/lat-pulldown.ts'),
  },
];
