// 数字の入力の計算（src/react/dial-core.ts・number-pad-core.ts）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatNumber, nextDelay, stepValue } from '../src/react/dial-core.ts';
import { padPress, padStart, padText, padValue } from '../src/react/number-pad-core.ts';

const range = { step: 2.5, min: 0, max: 400 };

test('stepValue: 刻みの分だけ動き、端で止まる', () => {
  assert.equal(stepValue(50, 1, range), 52.5);
  assert.equal(stepValue(50, -1, range), 47.5);
  assert.equal(stepValue(1, -1, range), 0);
  assert.equal(stepValue(399, 1, range), 400);
  assert.equal(stepValue(400, 1, range), 400);
});

test('stepValue: 小数の刻みでも、端数の誤差が出ない', () => {
  let v = 0;
  for (let i = 0; i < 30; i++) v = stepValue(v, 1, { step: 0.1, min: 0, max: 100 });
  assert.equal(v, 3);
  assert.equal(stepValue(1.25, 1, { step: 1.25, min: 0, max: 100 }), 2.5);
});

test('nextDelay: 長押しは、少し待ってからくり返し、だんだん速くなる（速さには上限がある）', () => {
  const delays = [];
  for (let d = nextDelay(null), i = 0; i < 40; i++, d = nextDelay(d)) delays.push(d);
  assert.equal(delays[0], 380);
  assert.equal(delays[1], 130);
  assert.ok(delays[5] < delays[2]);
  assert.equal(delays.at(-1), 55);
});

test('formatNumber: いらない 0 を付けない。4けたは区切る', () => {
  assert.equal(formatNumber(50), '50');
  assert.equal(formatNumber(47.5), '47.5');
  assert.equal(formatNumber(1.25), '1.25');
  assert.equal(formatNumber(8432), '8,432');
  assert.equal(formatNumber(65, 1), '65.0');
});

/** 続けてキーを押す */
const type = (state, keys, decimals = true) => [...keys].reduce((s, k) => padPress(s, k === '<' ? 'back' : k, decimals), state);

test('数字の入力: 最初の数字で、今の値と置き換わる。押さずに決めれば、今の値のまま', () => {
  const start = padStart(47.5);
  assert.equal(padText(start), '47.5');
  assert.equal(padValue(start), 47.5);
  assert.equal(padValue(type(start, '60')), 60);
  assert.equal(padValue(type(start, '62.5')), 62.5);
});

test('数字の入力: 消す', () => {
  assert.equal(padText(type(padStart(47.5), '<')), '0', '最初に消すと、空（0）にもどる');
  assert.equal(padText(type(padStart(0), '125<')), '12');
  assert.equal(padText(type(padStart(0), '1<<<')), '0');
});

test('数字の入力: 小数点は1つ、小数は2けた、整数は4けたまで。頭の 0 は付けない', () => {
  assert.equal(padText(type(padStart(0), '.5')), '0.5');
  assert.equal(padText(type(padStart(0), '1.2.55')), '1.25');
  assert.equal(padText(type(padStart(0), '12345')), '1234');
  assert.equal(padText(type(padStart(0), '007')), '7');
  assert.equal(padText(type(padStart(0), '5.')), '5.');
  assert.equal(padValue(type(padStart(0), '5.')), 5);
});

test('数字の入力: 小数を使わないとき（回数）は、小数点を受け付けない', () => {
  assert.equal(padText(type(padStart(10), '1.2', false)), '12');
});
