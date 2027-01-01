// 速く2回押したときの2回目を、別のものに当てない（src/react/second-tap.ts）。本物の画面での確かめは tests/screens/twice.spec.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isStrayTap } from '../src/react/second-tap.ts';

const DONE = { name: '決定' }, DELETE = { name: '消す' };
const first = { at: 1000, x: 100, y: 700, target: DONE, button: true };
const tap = (ms, more = {}) => ({ at: 1000 + ms, x: 104, y: 697, target: DELETE, button: true, ...more });

test('同じ所をすぐに押して、別のものに当たったら止める', () => {
  for (const ms of [0, 120, 399]) assert.equal(isStrayTap(first, tap(ms), DELETE), true, `${ms}ミリ秒`);
});

test('止めないもの: 初めて押した・0.4秒たった・離れた所・同じもの', () => {
  assert.equal(isStrayTap(null, tap(0), DELETE), false);
  assert.equal(isStrayTap(first, tap(400), DELETE), false);
  assert.equal(isStrayTap(first, tap(100, { x: 140 }), DELETE), false);
  assert.equal(isStrayTap(first, tap(100, { target: DONE }), DONE), false);
});

test('ボタンとボタンでない所の間でも止める。どちらもボタンでなければ、止めない（ふり返りを速くめくる）', () => {
  const page = { ...first, target: '文字', button: false };
  assert.equal(isStrayTap(first, tap(100, { target: '外側', button: false }), '外側'), true, '確かめの画面の外側');
  assert.equal(isStrayTap(page, tap(100), DELETE), true);
  assert.equal(isStrayTap(page, tap(100, { target: '次の文字', button: false }), '次の文字'), false);
});

test('となり合うボタンのさかい目を続けて押したときは止めない（1回目のものが、まだそこにある）', () => {
  assert.equal(isStrayTap(first, tap(100), DONE), false);
});
