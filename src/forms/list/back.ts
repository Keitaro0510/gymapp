// 背中の種目のフォーム
import type { FormSource } from '../types.ts';

export const BACK: readonly FormSource[] = [
  {
    id: 'lat-pulldown', label: 'ラットプルダウン', aliases: ['プルダウン', 'ラットプル', 'フロントプルダウン', 'ラットプルダウン（ワイド）', 'ラットプルダウンマシン', 'ラットプルダウン（マシン）', 'ラットプルダウン（ケーブル）', 'ワイドグリップラットプルダウン', 'ワイドラットプルダウン', 'ラットプルダウン（フロント）'],
    view: { yaw: 145, pitch: 10, zoom: 1 }, tempo: { out: 1.8, hold: 0.5, back: 2.4, rest: 0.4, work: 'out' },
    light: { upper_back: { spot: 'trapMiddle' } },
    cues: ['胸を張り、肩を下げてから引き始める', '肘を、わきへ引き下ろす', '鎖骨の下まで引き、ゆっくり戻す'],
    cueAt: [1, 2, 3, 3],
    mistakes: ['体を倒して、反動で引く', 'バーを首の後ろに下ろす'],
    load: () => import('../moves/lat-pulldown.ts'),
  },
  {
    id: 'seated-row', label: 'シーテッドロウ', aliases: ['シーテッドケーブルロウ', 'シーテッドロウ（ケーブル）', 'シーテッドローイング', 'ケーブルロウ', 'ケーブルローイング', 'ロープーリーロウ', 'ロープーリー', 'シーテッドロウマシン', 'シーテッドロウ（マシン）'],
    view: { yaw: 145, pitch: 8, zoom: 0.95 }, tempo: { out: 1.4, hold: 0.6, back: 2, rest: 0.3, work: 'out' },
    light: { upper_back: { spot: 'trapMiddle' } },
    cues: ['胸を張り、肩甲骨を寄せて引き始める', '肘を、脇腹に沿って後ろへ引く', 'おへその上で止め、ゆっくり戻す'],
    cueAt: [1, 2, 3, 3],
    mistakes: ['体を後ろへ倒して、反動で引く', '背中が丸まる'],
    load: () => import('../moves/seated-row.ts'),
  },
  {
    id: 'standing-cable-row', label: 'スタンディングケーブルロウ', aliases: ['スタンディングロウ', 'ケーブルスタンディングロウ', '立位ケーブルロウ', '立ってケーブルロウ', 'スタンディングケーブルローイング'],
    view: { yaw: 146, pitch: 10, zoom: 1 }, tempo: { out: 1.4, hold: 0.5, back: 1.8, rest: 0.3, work: 'out' },
    light: { upper_back: { spot: 'trapMiddle' } },
    cues: ['お尻を少し引き、足裏全体で踏んばる', '肘を脇腹に沿わせ、おへその上へ引く', '胸を張ったまま、ゆっくり戻す'],
    cueAt: [1, 2, 2, 3],
    mistakes: ['体を後ろへ倒して引く', '肩をすくめて引く'],
    load: () => import('../moves/standing-cable-row.ts'),
  },
  {
    id: 'pull-up', label: '懸垂', aliases: ['チンニング', 'プルアップ', '順手懸垂', '自重懸垂', 'けんすい', 'ワイドグリップチンニング', 'ワイドチンニング', '懸垂（順手）', '懸垂（自重）', '懸垂（ワイド）', '加重懸垂', '懸垂（加重）', '加重チンニング', 'ワイドグリップ懸垂', 'ワイド懸垂'],
    view: { yaw: 158, pitch: 3, zoom: 1.06 }, tempo: { out: 2, hold: 0.4, back: 2.4, rest: 0.5, work: 'out' },
    light: { upper_back: { spot: 'trapMiddle' } },
    cues: ['肩を下げてから、引き始める', '肘を、脇腹へ引き下ろす', 'あごが棒を越えたら、ゆっくり下りる'],
    cueAt: [1, 2, 3, 3],
    mistakes: ['脚を振って、反動で上がる', '下で、腕を伸ばしきらない'],
    load: () => import('../moves/pull-up.ts'),
  },
  {
    id: 'bent-over-row', label: 'ベントオーバーロウ', aliases: ['ベントオーバーローイング', 'バーベルロウ', 'バーベルローイング', 'バーベルベントオーバーロウ', 'ベントロウ', 'ベントオーバーロウ（バーベル）', 'バーベルベントオーバーローイング'],
    view: { yaw: 72, pitch: 11, zoom: 1 }, tempo: { out: 1.3, hold: 0.4, back: 1.8, rest: 0.4, work: 'out' },
    light: { upper_back: { spot: 'trapMiddle' } },
    cues: ['背中を平らにし、胴を動かさない', '肘を、天井の方へ引き上げる', 'おへその上に当てて、ゆっくり下ろす'],
    cueAt: [1, 2, 3, 3],
    mistakes: ['体を起こして、反動で引く', '背中が丸まる'],
    load: () => import('../moves/bent-over-row.ts'),
  },
  {
    id: 'one-arm-dumbbell-row', label: 'ワンハンドダンベルロウ', aliases: ['ワンハンドロウ', 'ワンハンドローイング', 'ワンハンドダンベルローイング', 'ワンアームダンベルロウ', 'ワンアームロウ', 'ダンベルロウ', 'ダンベルローイング', '片手ダンベルロウ', '片手ロウ', 'ダンベルロウ（片手）', 'ワンハンドロウ（ダンベル）'],
    view: { yaw: 83, pitch: 12, zoom: 0.93 }, tempo: { out: 1.3, hold: 0.4, back: 1.8, rest: 0.4, work: 'out' },
    light: { lats: { sides: [1, 0.1] }, upper_back: { sides: [1, 0.35], spot: 'trapMiddle' }, delt_rear: { sides: [1, 0] }, biceps: { sides: [1, 0] } },
    cues: ['背中を平らに、床と平行に保つ', '肘を、腰の方へ引く', '前腕は、いつも真下へ垂らす'],
    cueAt: [1, 2, 2, 3],
    mistakes: ['体をひねって引き上げる', '肩の方へ、まっすぐ引く'],
    load: () => import('../moves/one-arm-dumbbell-row.ts'),
  },
];
