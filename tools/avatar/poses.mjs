// 代表の姿勢を、関節ごとの回転と移動の表にして書き出す（weights.py・build.py が読む）。 node poses.mjs <出力先.json>
import { writeFileSync } from 'node:fs';
import { restFrame, solve } from '../../src/forms/rig.ts';
import { BONES, BONE_REST, boneTable, fillBones } from '../../src/avatar/skin.ts';
import { POSES } from './poses.ts';

const table = frame => { const t = boneTable(); fillBones(frame, t); return [...t].map(v => Math.round(v * 1e6) / 1e6); };
const poses = { rest: table(restFrame()) };
for (const [name, pose] of Object.entries(POSES)) {
  const rig = solve(pose);
  for (const s of ['L', 'R']) if (rig.arm[s].miss > 0.02 || rig.leg[s].miss > 0.02) console.warn(`${name}: 手足が届いていない（${s} 腕 ${rig.arm[s].miss.toFixed(3)} 脚 ${rig.leg[s].miss.toFixed(3)}）`);
  poses[name] = table(rig.frame);
}
writeFileSync(process.argv[2], JSON.stringify({ bones: BONES, rest: BONE_REST, poses }));
console.log(BONES.length, '関節', Object.keys(poses).length, '姿勢');
