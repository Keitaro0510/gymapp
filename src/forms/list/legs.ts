// 脚の種目のフォーム
import type { FormSource } from '../types.ts';

export const LEGS: readonly FormSource[] = [
  {
    id: 'squat', label: 'バーベルスクワット', aliases: ['スクワット', 'バックスクワット', 'バーベルバックスクワット', 'ハイバースクワット'],
    view: { yaw: 50, pitch: 8, zoom: 1 }, tempo: { out: 2.2, hold: 0.3, back: 1.4, rest: 0.7, work: 'back' },
    cues: ['足の真ん中に体重を乗せる', 'つま先と同じ向きに膝を出す', '胸を張ったまま、しゃがむ'],
    mistakes: ['膝が内側に入る', '腰が丸まる'],
    load: () => import('../moves/squat.ts'),
  },
  {
    id: 'deadlift', label: 'デッドリフト', aliases: ['バーベルデッドリフト', 'コンベンショナルデッドリフト', '床引きデッドリフト'],
    view: { yaw: 115, pitch: 10, zoom: 0.92 }, tempo: { out: 1.6, hold: 0.5, back: 1.8, rest: 0.8, work: 'out' },
    cues: ['バーを、すねに近づけて構える', '足で床を押して、引き始める', '背中は平らなまま、体に沿わせる'],
    mistakes: ['腰が丸まる', '上で、体を反らしすぎる'],
    load: () => import('../moves/deadlift.ts'),
  },
];
