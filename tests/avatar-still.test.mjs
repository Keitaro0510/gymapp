// 静止画の体（src/avatar/still/。tools/avatar/still.mjs が書き出す）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MUSCLES } from '../src/muscles.ts';
import { FRAME } from '../src/avatar/frame.ts';
import { CURVES, STILL, stillUrl } from '../src/avatar/still/data.ts';

const sides = Object.entries(STILL);
const names = sides.flatMap(([side, art]) => [side, `${side}-dim`, ...Object.keys(art.muscles).flatMap(m => ['warm', 'hot', 'cool'].map(k => `${side}-${m}-${k}`))]);

test('静止画: データにある絵がすべてあり、余りがなく、合計 500KB 以下', () => {
  const dir = new URL('../src/avatar/still/', import.meta.url);
  assert.deepEqual(readdirSync(dir).filter(f => f.endsWith('.webp')).sort(), names.map(n => `still-${n}.webp`).sort());
  const total = names.reduce((sum, n) => { const url = new URL(stillUrl(n)); url.search = ''; return sum + statSync(fileURLToPath(url)).size; }, 0);
  assert.ok(total <= 500_000, `${total} バイト`);
});

test('静止画: 14の部位が、前か後ろのどちらかにある', () => {
  const seen = new Set(sides.flatMap(([, art]) => Object.keys(art.muscles)));
  assert.deepEqual([...seen].sort(), MUSCLES.map(m => m.id).sort());
});

test('静止画: 層の位置・引き出し線の先・輪郭が、枠の中にある', () => {
  for (const [side, art] of sides) for (const [m, a] of Object.entries(art.muscles)) {
    for (const [x, y, w, h] of [a.warm, a.hot, a.cool]) assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 100.01 && y + h <= 100.01, `${side} ${m}`);
    for (const [x, y] of [a.left, a.right]) assert.ok(x > 0 && x < FRAME.width && y > 0 && y < FRAME.height, `${side} ${m}`);
    assert.ok(a.left[0] <= a.right[0], `${side} ${m}: 画面の左右`);
    assert.match(a.path, /^(M\d+ \d+(L\d+ \d+){2,}Z)+$/, `${side} ${m}`);
  }
});

test('静止画: 濃さと opacity の対応は、0 から 1 まで下がらない', () => {
  for (const c of Object.values(CURVES)) {
    assert.equal(c.length, 11); assert.equal(c[0], 0); assert.equal(c[10], 1);
    c.forEach((v, i) => assert.ok(i === 0 || v >= c[i - 1]));
  }
});
