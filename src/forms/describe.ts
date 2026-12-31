// 動きの、始めと終わりの姿勢を、短い言葉にする（画面が見えない人の、読み上げ用）。
// 種目ごとに文を書かなくてよいように、始めと終わりで大きく変わる関節だけを、角度から言葉にする
import { angleBetween, sub } from './math.ts';
import { poseAt } from './motion.ts';
import type { Motion } from './motion.ts';
import type { Rig, SideName } from './rig.ts';

/** 関節ごとの、角度（度）の出し方と、[その角度まで, 言葉] の並び。left は、始めと終わりでこれだけ違えば言う */
const JOINTS: readonly { change: number; angle(r: Rig, s: SideName): number; words: readonly (readonly [number, string])[] }[] = [
  { change: 25, angle: (r, s) => angleBetween(sub(r.pos(`fore${s}`), r.pos(`arm${s}`)), sub(r.pos('pelvis'), r.pos('neck'))), words: [[40, '腕を下ろす'], [70, '腕を斜めに上げる'], [120, '腕を肩の高さに上げる'], [180, '腕を頭の上に上げる']] },
  { change: 25, angle: (r, s) => r.arm[s].bend, words: [[35, '肘を伸ばす'], [105, '肘を曲げる'], [180, '肘を深く曲げる']] },
  { change: 20, angle: r => angleBetween(sub(r.pos('neck'), r.pos('chest')), sub(r.pos('spine1'), r.pos('pelvis'))), words: [[25, '背中を伸ばす'], [180, '背中を丸める']] },
  { change: 25, angle: (r, s) => 180 - angleBetween(sub(r.pos(`shin${s}`), r.pos(`thigh${s}`)), sub(r.pos('neck'), r.pos('pelvis'))), words: [[35, '股関節を伸ばす'], [95, '股関節を曲げる'], [180, '股関節を深く曲げる']] },
  { change: 25, angle: (r, s) => r.leg[s].bend, words: [[35, '膝を伸ばす'], [100, '膝を曲げる'], [180, '膝を深く曲げる']] },
  { change: 12, angle: (r, s) => angleBetween(sub(r.leg[s].tip, r.leg[s].heel), sub(r.pos(`foot${s}`), r.pos(`shin${s}`))) - 90, words: [[14, 'かかとを下ろす'], [180, 'かかとを上げる']] },
];

/** 例: 「始めは、股関節を伸ばす・膝を伸ばす。終わりは、股関節を深く曲げる・膝を深く曲げる」 */
export function describeMove(at: Motion): string {
  const { rig: a } = poseAt(at, 0), { rig: b } = poseAt(at, 1);
  const start: string[] = [], end: string[] = [];
  for (const { change, angle, words } of JOINTS) {
    // 左右で違う動きは、大きく動く側
    const side = Math.abs(angle(b, 'L') - angle(a, 'L')) >= Math.abs(angle(b, 'R') - angle(a, 'R')) ? 'L' : 'R', from = angle(a, side), to = angle(b, side);
    const word = (deg: number): string => (words.find(([limit]) => deg <= limit) ?? words.at(-1)!)[1];
    if (Math.abs(to - from) < change || word(from) === word(to)) continue;
    start.push(word(from)); end.push(word(to));
  }
  return start.length ? `始めは、${start.join('・')}。終わりは、${end.join('・')}` : '';
}
