// マシンラテラルレイズ: 座って、肘を直角に曲げたまま、腕の外側でパッドを肩の高さまで押し上げる。肩は、耳から離しておく
import { lateralRaise } from '../machines.ts';
import type { Motion } from '../motion.ts';

const machine = lateralRaise();
export const at: Motion = u => ({ ...machine.at(u), blades: { up: -3 } });
