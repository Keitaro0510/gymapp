// 肩の種目のフォーム
import type { FormSource } from '../types.ts';

export const SHOULDERS: readonly FormSource[] = [
  {
    id: 'lateral-raise', label: 'ダンベルサイドレイズ', aliases: ['サイドレイズ', 'ラテラルレイズ', 'ダンベルラテラルレイズ', 'スタンディングサイドレイズ'],
    view: { yaw: 25, pitch: 8, zoom: 1 }, tempo: { out: 1.2, hold: 0.4, back: 1.8, rest: 0.4, work: 'out' },
    cues: ['肘から、横へ持ち上げる', '真横より、少し前へ', '肩の高さで止める'],
    mistakes: ['肩をすくめる', '体を振って、反動で上げる'],
    load: () => import('../moves/lateral-raise.ts'),
  },
];
