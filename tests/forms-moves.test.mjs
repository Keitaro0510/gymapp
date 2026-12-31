// 一覧にある種目の動き（src/forms/moves/）が、どれも checkMove（src/forms/check.ts）で何も言われないか・力を出す向きが合っているか。
// 落ちたら、文に「何が・どこで・どれだけおかしいか」が出る。node tools/forms/check.mjs <id> で、姿勢の表も見られる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkMove } from '../src/forms/check.ts';
import { placed } from '../src/forms/gear.ts';
import { FORM_LIST, loadMove } from '../src/forms/index.ts';
import { poseAt } from '../src/forms/motion.ts';
import { JOINTS } from '../src/forms/skeleton.ts';

/** 力を出すと上がる物。マシンとケーブルでは「持ち上がる重り」 */
const LOAD = /バーベル|EZバー|ダンベル|スミスのバー|持ち上がる重り|そり/;
/** 重りの高さ。重りのない種目では、体の高さ（関節の平均） */
const height = (at, u) => {
  const { rig, gear } = poseAt(at, u), loads = gear.filter(g => LOAD.test(g.name)).flatMap(g => placed(g)).map(p => (p.shape === 'rod' ? (p.from[1] + p.to[1]) / 2 : p.at[1]));
  const all = loads.length ? loads : JOINTS.map(j => rig.pos(j)[1]);
  return all.reduce((a, b) => a + b) / all.length;
};

for (const { id, label } of FORM_LIST) test(`動きの確かめ: ${label}（${id}）`, async () => {
  const move = await loadMove(id), problems = checkMove(move);
  assert.ok(!problems.length, `${problems.length}件\n  ${problems.join('\n  ')}`);
  const work = height(move.at, 1) > height(move.at, 0) ? 'out' : 'back';
  assert.equal(move.info.tempo.work, work, `重りか体が上がるのは${work === 'out' ? '行き（u=0→1）' : '戻り（u=1→0）'}なので、tempo.work は '${work}'。逆だと、筋肉が、下ろすときに強く光る`);
});
