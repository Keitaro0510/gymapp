// 背中の種目のフォーム
import type { FormSource } from '../types.ts';

export const BACK: readonly FormSource[] = [
  {
    id: 'lat-pulldown', label: 'ラットプルダウン', aliases: ['プルダウン', 'ラットプル', 'フロントプルダウン'],
    view: { yaw: 145, pitch: 10, zoom: 1 }, tempo: { out: 1.3, hold: 0.5, back: 2, rest: 0.4, work: 'out' },
    cues: ['肩を下げてから、引き始める', '肘を、わきへ引き下ろす', '胸を張って、鎖骨の下まで'],
    mistakes: ['体を倒して、反動で引く', 'バーを首の後ろに下ろす'],
    load: () => import('../moves/lat-pulldown.ts'),
  },
  {
    id: 'seated-row', label: 'シーテッドロウ', aliases: ['シーテッドケーブルロウ', 'シーテッドロウ（ケーブル）', 'シーテッドローイング', 'ケーブルロウ', 'ケーブルローイング', 'ロープーリーロウ', 'ロープーリー'],
    view: { yaw: 112, pitch: 10, zoom: 1 }, tempo: { out: 1.4, hold: 0.6, back: 2, rest: 0.3, work: 'out' },
    cues: ['肩を下げてから、引き始める', '肘を、脇腹に沿って後ろへ引く', '胸を張り、おへその上へ引く'],
    mistakes: ['体を後ろへ倒して、反動で引く', '背中が丸まる'],
    load: () => import('../moves/seated-row.ts'),
  },
];
