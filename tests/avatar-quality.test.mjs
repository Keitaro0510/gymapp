// 遅い端末で、描く細かさを落とす段取り（src/avatar/quality.ts）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QUALITY, createTuner } from '../src/avatar/quality.ts';

/** 段ごとの1コマの時間（ms）を決めて、300コマ描く。切りかわった段の並びを返す */
function run(cost) {
  const t = createTuner(), seen = [t.level];
  for (let i = 0; i < 300; i++) if (t.add(cost(t.level, i))) seen.push(t.level);
  return seen;
}

test('60コマ／秒で描けていれば、細かさは変わらない', () => {
  assert.deepEqual(run(() => 16.7), [0]);
  assert.deepEqual(run((level, i) => (i % 9 ? 16.7 : 50)), [0], 'ときどき引っかかるだけ');
  assert.deepEqual(run((level, i) => (i < 8 ? 120 : 16.7)), [0], '始まりだけ重い');
});

test('遅ければ、足りるまで1段ずつ軽くする', () => {
  assert.deepEqual(run(level => [30, 18, 12][level]), [0, 1]);
  assert.deepEqual(run(level => [60, 40, 25][level]), [0, 1, 2]);
  assert.equal(QUALITY.length, 3);
});

test('軽くしても速くならなければ、元の細かさに戻す', () => {
  assert.deepEqual(run(() => 33.3), [0, 1, 0], '電池の節約で、1秒30コマ');
  assert.deepEqual(run(level => [50, 33, 33][level]), [0, 1, 2, 1]);
});
