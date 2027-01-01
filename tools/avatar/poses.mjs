// 代表の姿勢と、腕をいろいろな向きへ動かした姿勢を、関節ごとの回転と移動の表にして書き出す（weights.py・soft.py・build.py と、tools/forms/balls.py が読む）。
// node poses.mjs <出力先.json>
import { writeFileSync } from 'node:fs';
import { restFrame, solve } from '../../src/forms/rig.ts';
import { JOINTS, restOf } from '../../src/forms/skeleton.ts';
import { BONES, BONE_REST, boneTable, fillBones, FIX } from '../../src/avatar/skin.ts';
import { POSES } from './poses.ts';

/** 腕を上げる角度 e（0 が真下）と、向き a（0 が真横、90 が前、−35 が後ろ）を、まんべんなく。soft.py が、肩の形のお手本を作る */
function* sweep() {
  for (const e of [35, 65, 90, 115, 140, 160, 175]) for (const a of [-35, 0, 45, 90, 115]) {
    if ((a < 0 && e > 100) || (a > 100 && e > 130)) continue;
    const s = Math.sin(e * Math.PI / 180), k = a * Math.PI / 180;
    const toward = e < 60 ? [0, 0, 1] : e < 130 ? (a > 60 ? [-0.6, 0.6, 0] : [0, 0.5, 1]) : [-0.4, 0.2, 1];
    yield [`arm${e}/${a}`, { ...POSES.stand, arms: { upper: [s * Math.cos(k), -Math.cos(e * Math.PI / 180), s * Math.sin(k)], bend: 35, toward, turn: 90 } }];
  }
  // 腕を、骨の軸まわりに内と外へひねった姿勢（ひねりは、肩から肘へ少しずつ増える）
  for (const [e, a, inward, outward] of [[15, 30, [-1, 0, 0], [1, 0, 0]], [50, 20, [0, -1, 0.2], [0, 1, -0.2]], [85, 20, [0, -1, 0.2], [0, 1, -0.2]]]) for (const [name, toward] of [['内', inward], ['外', outward]]) {
    const s = Math.sin(e * Math.PI / 180), k = a * Math.PI / 180;
    yield [`arm${e}/${a}${name}`, { ...POSES.stand, arms: { upper: [s * Math.cos(k), -Math.cos(e * Math.PI / 180), s * Math.sin(k)], bend: 35, toward, turn: 90 } }];
  }
  // 肘だけを曲げた姿勢（soft.py が、肘の形のお手本を作る）
  for (const [bend, turn] of [[15, 90], [35, 90], [55, 90], [75, 90], [95, 90], [115, 90], [135, 90], [150, 90], [95, 0], [95, 180], [135, 0], [135, 180]]) yield [`arm肘${bend}/${turn}`, { ...POSES.stand, arms: { upper: [0.25, -1, 0.1], bend, toward: [0, 0, 1], turn } }];
}
/** 股と膝と背中を、まんべんなく曲げた姿勢（balls.py だけが使う） */
function* bends() {
  const { arms } = POSES.stand, body = { hips: [0, 1, 0], arms };
  for (const flex of [-15, 25, 50, 70, 85, 100, 115, 130]) for (const out of [2, 25]) {
    const f = flex * Math.PI / 180, o = out * Math.PI / 180;
    yield { ...body, legs: { thigh: [Math.sin(o), -Math.cos(f) * Math.cos(o), Math.sin(f) * Math.cos(o)], bend: Math.max(5, Math.min(140, flex * 1.1)) } };
  }
  for (const bend of [30, 60, 90, 120, 140]) yield { ...body, legs: { thigh: [0.05, -1, 0.3], bend, ankle: 60 - bend } };
  for (const spine of [-22, 15, 30, 45]) yield { ...POSES.stand, spine, neck: -spine / 2 };
}
const short = t => [...t].map(v => Math.round(v * 1e6) / 1e6), table = frame => { const t = boneTable(); fillBones(frame, t); return short(t); };
const poses = { rest: table(restFrame()) };
for (const [name, pose] of [...Object.entries(POSES), ...sweep()]) {
  const rig = solve(pose);
  for (const s of ['L', 'R']) if (rig.arm[s].miss > 0.02 || rig.leg[s].miss > 0.02) console.warn(`${name}: 手足が届いていない（${s} 腕 ${rig.arm[s].miss.toFixed(3)} 脚 ${rig.leg[s].miss.toFixed(3)}）`);
  poses[name] = table(rig.frame);
}
// balls.py には、RigFrame の関節の位置と回転も渡す。股と膝の、皮ふを筋肉へ寄せる補正（skin.ts の folded）は、効かせない（筋肉のない袋だけを寄せるのに、そこにある球が丸ごと上がって、座面とのすき間を、本物の皮ふより 1cm 近く大きく見積もる）
const plain = t => { for (const b of ['thighL', 'thighR', 'shinL', 'shinR']) t[BONES.indexOf(b) * 8 + 7] = 0; return t; };
const rigs = [...Object.values(POSES), ...[...sweep()].map(([, pose]) => pose), ...bends()].map(pose => { const { frame } = solve(pose); return { t: plain(table(frame)), p: short(frame.p), q: short(frame.q) }; });
writeFileSync(process.argv[2], JSON.stringify({ bones: BONES, rest: BONE_REST, poses, joints: JOINTS, jointRest: JOINTS.map(restOf), fix: FIX, rigs }));
console.log(BONES.length, '関節', Object.keys(poses).length, '姿勢');
