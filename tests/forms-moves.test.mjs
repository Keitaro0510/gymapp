// 一覧にある種目の動き（src/forms/moves/）が、どれも checkMove（src/forms/check.ts）で何も言われないか。
// 落ちたら、文に「何が・どこで・どれだけおかしいか」が出る。node tools/forms/check.mjs <id> で、姿勢の表も見られる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkMove } from '../src/forms/check.ts';
import { FORM_LIST, loadMove } from '../src/forms/index.ts';

for (const { id, label } of FORM_LIST) test(`動きの確かめ: ${label}（${id}）`, async () => {
  const problems = checkMove(await loadMove(id));
  assert.ok(!problems.length, `${problems.length}件\n  ${problems.join('\n  ')}`);
});
