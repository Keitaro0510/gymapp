// ペックデックフライ: 背中を背もたれに付け、肘を軽く曲げたまま、縦の握りを胸の前で合わせる
import { pecDeck } from '../machines.ts';
import { mix } from '../motion.ts';
import type { Motion } from '../motion.ts';

const M = pecDeck({ to: -10 });

export const at: Motion = u => ({ ...M.at(u), blades: { back: mix(6, 0, u), up: -3 } });
