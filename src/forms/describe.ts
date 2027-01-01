// 動きの、始めと終わりの姿勢を、短い言葉にする（画面が見えない人の、読み上げ用）。
// 種目ごとに文を書かなくてよいように、始めと終わりで大きく変わる所だけを、体の形から言葉にする
import { angleBetween, qInv, qRot, sub } from './math.ts';
import { poseAt } from './motion.ts';
import type { Motion } from './motion.ts';
import type { Rig, SideName } from './rig.ts';
import type { Vec3 } from './skeleton.ts';

/** 体の1か所の、いまの形（度）と、それを言う言葉 */
type Look = (r: Rig, s: SideName) => readonly [at: readonly number[], word: string];
const bent = (name: string, deg: number): ReturnType<Look> => [[deg], `${name}を${deg < 35 ? '伸ばす' : deg < 100 ? '曲げる' : '深く曲げる'}`];

/** 上腕の向きを、胸から見て言う。曲げた肘が胸の面より後ろなら「後ろへ引く」（ロウの終わり）。真下に垂れていれば、体を倒していても「下ろす」 */
const arm: Look = (r, s) => {
  const upper = sub(r.pos(`fore${s}`), r.pos(`arm${s}`)), v = qRot(qInv(r.rot('chest')), upper), away = (to: Vec3): number => angleBetween(v, to);
  const front = away([0, 0, 1]), down = away([0, -1, 0]), hangs = angleBetween(upper, [0, -1, 0]) < 32, pulled = front > 100 && down < 80 && r.arm[s].bend > 60;
  return [[front, down], pulled ? '肘を後ろへ引く' : hangs || down < 40 ? '腕を下ろす' : down > 120 ? '腕を頭の上に上げる' : front < 53 ? '腕を前に出す' : '腕を横に広げる'];
};
const back: Look = r => { const deg = angleBetween(sub(r.pos('neck'), r.pos('chest')), sub(r.pos('spine1'), r.pos('pelvis'))); return [[deg], `背中を${deg < 25 ? '伸ばす' : '丸める'}`]; };
const hip: Look = (r, s) => bent('股関節', angleBetween(sub(r.pos(`thigh${s}`), r.pos(`shin${s}`)), sub(r.pos('neck'), r.pos('pelvis'))));
const heel: Look = (r, s) => { const deg = 90 - angleBetween(sub(r.leg[s].tip, r.leg[s].heel), sub(r.pos(`foot${s}`), r.pos(`shin${s}`))); return [[deg], `かかとを${deg < 14 ? '下ろす' : '上げる'}`]; };

/** 例: 「始めは、股関節を伸ばす・膝を伸ばす。終わりは、股関節を深く曲げる・膝を深く曲げる」 */
export function describeMove(at: Motion): string {
  const { rig: a } = poseAt(at, 0), { rig: b } = poseAt(at, 1), start: string[] = [], end: string[] = [];
  /** 始めと終わりで change 度より大きく変わって、言葉も変わるなら言う。左右で違う動きは、先に見つかった側 */
  const say = (look: Look, change: number): void => {
    for (const s of ['L', 'R'] as const) {
      const [from, before] = look(a, s), [to, after] = look(b, s);
      if (before !== after && Math.hypot(...from.map((x, i) => x - to[i]!)) > change) { start.push(before); end.push(after); return; }
    }
  };
  say(arm, 25); say((r, s) => bent('肘', r.arm[s].bend), 38); say(back, 15); say(hip, 38); say((r, s) => bent('膝', r.leg[s].bend), 38);
  if (!start.length) say(heel, 12); // ほかが動かない種目（カーフレイズ）だけ
  return start.length ? `始めは、${start.join('・')}。終わりは、${end.join('・')}` : '';
}
