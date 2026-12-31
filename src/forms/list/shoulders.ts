// 肩の種目のフォーム
import type { FormSource } from '../types.ts';

export const SHOULDERS: readonly FormSource[] = [
  {
    id: 'smith-shoulder-press', label: 'スミスショルダープレス',
    aliases: ['スミスマシンショルダープレス', 'スミスマシンのショルダープレス', 'シーテッドスミスショルダープレス', 'スミスマシンオーバーヘッドプレス', 'スミスミリタリープレス', 'スミスマシンミリタリープレス', 'スミスフロントプレス'],
    view: { yaw: 40, pitch: 8, zoom: 0.95 }, tempo: { out: 2, hold: 0.3, back: 1.4, rest: 0.5, work: 'back' },
    cues: ['背中とお尻を、背もたれに付ける', 'バーは、あごの高さまで下ろす', '前腕を立てたまま、真上へ押す'],
    mistakes: ['腰を反らせて、胸で押す', '肘が、バーより後ろへ引ける'],
    load: () => import('../moves/smith-shoulder-press.ts'),
  },
  {
    id: 'dumbbell-shoulder-press', label: 'ダンベルショルダープレス',
    aliases: ['シーテッドダンベルショルダープレス', 'シーテッドダンベルプレス', 'DBショルダープレス', 'ダンベルオーバーヘッドプレス', 'ダンベルミリタリープレス'],
    view: { yaw: 30, pitch: 8, zoom: 1 }, tempo: { out: 1.4, hold: 0.3, back: 2, rest: 0.3, work: 'out' },
    cues: ['肘は、真横より少し前に置く', '前腕を立てたまま、上げ下げする', 'あばらを下げて、腰を反らさない'],
    mistakes: ['腰が反って、胸で押す形になる', '上でダンベルをぶつける'],
    load: () => import('../moves/dumbbell-shoulder-press.ts'),
  },
  {
    id: 'overhead-press', label: 'オーバーヘッドプレス',
    aliases: ['OHP', 'バーベルオーバーヘッドプレス', 'ミリタリープレス', 'バーベルショルダープレス', 'スタンディングショルダープレス', 'スタンディングバーベルプレス', 'ストリクトプレス', 'スタンディングプレス', 'バーベルミリタリープレス'],
    view: { yaw: 30, pitch: 6, zoom: 0.97 }, tempo: { out: 1.6, hold: 0.4, back: 1.8, rest: 0.5, work: 'out' },
    cues: ['お腹とお尻を固めて立つ', 'あごを引いて、バーをまっすぐ上へ', '額を過ぎたら、頭を腕の間へ'],
    mistakes: ['腰を反らせて押す', 'バーが顔をよけて、前へ回る'],
    load: () => import('../moves/overhead-press.ts'),
  },
  {
    id: 'lateral-raise', label: 'ダンベルサイドレイズ', aliases: ['サイドレイズ', 'ラテラルレイズ', 'ダンベルラテラルレイズ', 'スタンディングサイドレイズ'],
    view: { yaw: 25, pitch: 8, zoom: 1 }, tempo: { out: 1.2, hold: 0.4, back: 1.8, rest: 0.4, work: 'out' },
    cues: ['肘から、横へ持ち上げる', '真横より、少し前へ', '肩の高さで止める'],
    mistakes: ['肩をすくめる', '体を振って、反動で上げる'],
    load: () => import('../moves/lateral-raise.ts'),
  },
  {
    id: 'machine-lateral-raise', label: 'マシンラテラルレイズ',
    aliases: ['ラテラルレイズマシン', 'マシンサイドレイズ', 'サイドレイズマシン', 'シーテッドサイドレイズマシン', 'サイドレイズ（マシン）', 'ラテラルレイズ（マシン）', 'ショルダーラテラルレイズマシン'],
    view: { yaw: 20, pitch: 8, zoom: 1 }, tempo: { out: 1.5, hold: 0.5, back: 2, rest: 0.4, work: 'out' },
    cues: ['肩と、マシンの軸の高さを合わせる', '手ではなく、肘で押し上げる', '肘が、肩の高さに来たら止める'],
    mistakes: ['肩をすくめて上げる', '手で引き上げて、肘が下がる'],
    load: () => import('../moves/machine-lateral-raise.ts'),
  },
  {
    id: 'upright-row', label: 'アップライトロウ', aliases: ['アップライトローイング', 'バーベルアップライトロウ', 'アップライトロウ（バーベル）', 'アップライト'],
    view: { yaw: 25, pitch: 8, zoom: 1 }, tempo: { out: 1.4, hold: 0.4, back: 1.8, rest: 0.4, work: 'out' },
    cues: ['肘から、斜め上へ引き上げる', 'バーは、体のすぐ前を通す', '肘が、肩の高さに来たら止める'],
    mistakes: ['肘を肩より高く上げる', '手首で巻き上げる'],
    load: () => import('../moves/upright-row.ts'),
  },
  {
    id: 'face-pull', label: 'フェイスプル', aliases: ['ケーブルフェイスプル', 'ロープフェイスプル', 'フェースプル', 'フェイスプル（ロープ）', 'フェイスプル（ケーブル）'],
    view: { yaw: 132, pitch: 10, zoom: 1 }, tempo: { out: 1.4, hold: 0.5, back: 1.8, rest: 0.3, work: 'out' },
    cues: ['ロープの両端を、耳の横へ引く', '肘は、肩の高さに保つ', '引きながら、親指を後ろへ向ける'],
    mistakes: ['肘が下がって、ロウになる', '体を後ろへ倒して引く'],
    load: () => import('../moves/face-pull.ts'),
  },
  {
    id: 'dumbbell-rear-raise', label: 'ダンベルリアレイズ',
    aliases: ['リアレイズ', 'リアラテラルレイズ', 'リアサイドレイズ', 'ダンベルリアラテラルレイズ', 'リアデルトレイズ', 'ベントオーバーリアレイズ', 'ベントオーバーラテラルレイズ', 'ベントオーバーリアラテラルレイズ', 'ベントオーバーサイドレイズ', 'ダンベルリバースフライ', 'リアデルトフライ（ダンベル）', 'リアデルトダンベルフライ'],
    view: { yaw: 130, pitch: 18, zoom: 1 }, tempo: { out: 1.4, hold: 0.4, back: 2.2, rest: 0.4, work: 'out' },
    cues: ['背中を平らに、床とほぼ平行に倒す', '肘から、真横へ開く', '肩の高さで止め、ゆっくり下ろす'],
    mistakes: ['体を起こして、反動で上げる', '肘を後ろへ引いて、ロウになる'],
    load: () => import('../moves/dumbbell-rear-raise.ts'),
  },
];
