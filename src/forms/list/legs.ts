// 脚の種目のフォーム
import type { FormSource } from '../types.ts';

export const LEGS: readonly FormSource[] = [
  {
    id: 'squat', label: 'バーベルスクワット', aliases: ['スクワット', 'バックスクワット', 'バーベルバックスクワット', 'ハイバースクワット', 'スクワット（バーベル）', 'バックスクワット（バーベル）', 'パラレルスクワット'],
    view: { yaw: 34, pitch: 3, zoom: 1 }, tempo: { out: 2.2, hold: 0.3, back: 1.4, rest: 0.7, work: 'back' },
    light: { glutes: { spot: 'gluteMax', sides: [1.2, 1.2] }, hamstrings: { spot: 'hamBack' } },
    cues: ['足の真ん中に体重を乗せる', 'つま先と同じ向きに膝を出す', '胸を張ったまま、しゃがむ'],
    mistakes: ['膝が内側に入る', '腰が丸まる'],
    load: () => import('../moves/squat.ts'),
  },
  {
    id: 'leg-press', label: 'レッグプレス', aliases: ['45度レッグプレス', '45°レッグプレス', 'レッグプレス（45度）', 'レッグプレスマシン', 'インクラインレッグプレス', 'プレートロードレッグプレス', 'レッグプレス（マシン）'],
    view: { yaw: 126, pitch: 28, zoom: 0.78 }, tempo: { out: 2, hold: 0.3, back: 1.4, rest: 0.5, work: 'back' },
    cues: ['背中とお尻を、シートに付けたまま', '膝を、つま先と同じ向きに曲げる', 'かかとで押し、伸びきる前に止める'],
    mistakes: ['深く下ろしすぎて、腰が丸まる', '膝が内側に入る'],
    load: () => import('../moves/leg-press.ts'),
  },
  {
    id: 'bulgarian-split-squat', label: 'ブルガリアンスクワット', aliases: ['ブルガリアンスプリットスクワット', 'ダンベルブルガリアンスクワット', 'ブルガリアンスクワット（ダンベル）', 'ブルガリアンスクワット（自重）', 'ブルガリアン', 'ブルガリアスクワット', 'ブルガリアンスプリットスクワット（ダンベル）'],
    view: { yaw: 76, pitch: 8, zoom: 0.92 }, tempo: { out: 2, hold: 0.3, back: 1.4, rest: 0.5, work: 'back' },
    light: { quads: { sides: [1, 0.3] }, glutes: { sides: [1.5, 0.3] }, hamstrings: { sides: [1, 0.2] } },
    cues: ['前の足に体重を乗せて、真下へ', '後ろの膝を、床のすぐ上まで下ろす', '前足のかかとで、床を押して立つ'],
    mistakes: ['前の膝が内側に入る', '足の幅が狭く、ふらつく'],
    load: () => import('../moves/bulgarian-split-squat.ts'),
  },
  {
    id: 'romanian-deadlift', label: 'ルーマニアンデッドリフト', aliases: ['ルーマニアンデッド', 'ルーマニアデッドリフト', 'RDL', 'バーベルルーマニアンデッドリフト', 'ルーマニアンデッドリフト（バーベル）'],
    view: { yaw: 135, pitch: 18, zoom: 0.92 }, tempo: { out: 2.2, hold: 0.3, back: 1.5, rest: 0.5, work: 'back' },
    light: { hamstrings: { spot: 'hamBack' }, glutes: { spot: 'gluteMax', sides: [1.2, 1.2] }, erector: { sides: [1.45, 1.45] } },
    cues: ['膝は軽く曲げたまま、変えない', 'お尻を、真後ろへ引いていく', 'バーを、脚に沿わせて下ろす'],
    mistakes: ['背中が丸まる', '膝を曲げて、しゃがんでしまう'],
    load: () => import('../moves/romanian-deadlift.ts'),
  },
  {
    id: 'leg-extension', label: 'レッグエクステンション', aliases: ['レッグエクステンションマシン', 'マシンレッグエクステンション', 'レッグイクステンション', 'シーテッドレッグエクステンション', 'レッグエクステ', 'レッグエクステンション（マシン）'],
    view: { yaw: 54, pitch: 10, zoom: 0.94 }, tempo: { out: 1.3, hold: 0.5, back: 2, rest: 0.3, work: 'out' },
    cues: ['背中とお尻を、シートに付けたまま', '上で一度止めて、太ももをしめる', '重りを落とさず、ゆっくり戻す'],
    mistakes: ['お尻が座面から浮く', '反動をつけて、けり上げる'],
    load: () => import('../moves/leg-extension.ts'),
  },
  {
    id: 'leg-curl', label: 'レッグカール', aliases: ['シーテッドレッグカール', 'レッグカールマシン', 'マシンレッグカール', 'レッグカール（座って）', 'シーテッドレッグカールマシン', 'レッグカール（マシン）'],
    view: { yaw: 78, pitch: 0, zoom: 1.1 }, tempo: { out: 1.3, hold: 0.5, back: 2, rest: 0.3, work: 'out' },
    cues: ['太ももを、パッドでしっかり押さえる', 'かかとを、お尻の下へ引き込む', '膝がほぼ伸びるまで、ゆっくり戻す'],
    mistakes: ['腰が反って、お尻が浮く', '途中までしか曲げない'],
    load: () => import('../moves/leg-curl.ts'),
  },
  {
    id: 'hip-thrust', label: 'ヒップスラスト', aliases: ['バーベルヒップスラスト', 'ヒップスラスト（バーベル）', 'バーベルヒップスラスト（ベンチ）'],
    view: { yaw: 115, pitch: 4, zoom: 1 }, tempo: { out: 1.3, hold: 0.6, back: 2, rest: 0.4, work: 'out' },
    cues: ['肩から膝が、一直線になるまで上げる', 'あごを引いたまま、お尻をしめる', 'かかとで床を押す'],
    mistakes: ['上で腰を反らす', 'つま先で押して、すねが傾く'],
    load: () => import('../moves/hip-thrust.ts'),
  },
  {
    id: 'calf-raise', label: 'カーフレイズ', aliases: ['スタンディングカーフレイズ', 'カーフレイズ（立って）', '自重カーフレイズ', 'カーフレイズ（自重）', 'スタンディングカーフレイズ（自重）'],
    view: { yaw: 140, pitch: 6, zoom: 1 }, tempo: { out: 1.2, hold: 0.6, back: 2, rest: 0.4, work: 'out' },
    cues: ['かかとを、台の下までゆっくり下げる', '親指の付け根で押して、高く上がる', 'いちばん上で、一度止まる'],
    mistakes: ['膝を曲げて、はずみをつける', '下で、かかとを下げきらない'],
    load: () => import('../moves/calf-raise.ts'),
  },
  {
    id: 'deadlift', label: 'デッドリフト', aliases: ['バーベルデッドリフト', 'コンベンショナルデッドリフト', '床引きデッドリフト', 'デッドリフト（バーベル）', 'コンベンショナルデッド', '床引き'],
    view: { yaw: 135, pitch: 12, zoom: 0.92 }, tempo: { out: 1.6, hold: 0.5, back: 1.8, rest: 0.8, work: 'out' },
    light: { erector: { sides: [1.45, 1.45] } },
    cues: ['バーを、すねに近づけて構える', '足で床を押して、引き始める', '背中は平らに、バーは体に沿わせる'],
    mistakes: ['腰が丸まる', '上で、体を反らしすぎる'],
    load: () => import('../moves/deadlift.ts'),
  },
];
