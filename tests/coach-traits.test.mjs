// 種目の種類・道具・重さの刻み・回数の帯・休憩（src/coach/traits.ts）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exerciseDays } from '../src/coach/history.ts';
import { exerciseTraits, repRange, restSecFor } from '../src/coach/traits.ts';
import { DEFAULT_PARTS } from '../src/muscles.ts';

const set = (ex, kg, reps) => ({ ex, kg, reps, rpe: null, note: '' });
/** その種目で使った重さの一覧から、記録を作る（1日1つの重さ） */
const daysOf = (ex, ...kgs) => exerciseDays(kgs.map((kg, i) => ({ date: new Date(2026, 9, 1 + i, 19).toISOString(), sets: [set(ex, kg, 10)] })), ex);
const kindOf = (name, parts = DEFAULT_PARTS[name]) => exerciseTraits(name, parts, []).kind;
const equipmentOf = name => exerciseTraits(name, DEFAULT_PARTS[name], []).equipment;
const stepOf = (name, days, override) => exerciseTraits(name, DEFAULT_PARTS[name], days, override).step;

test('種類: 標準の39種目すべて', () => {
  const expected = {
    compound: ['ベンチプレス', 'スミスインクラインプレス', 'チェストプレス', 'チェストディップ', 'ダンベルベンチプレス', 'スミスショルダープレス',
      'ダンベルショルダープレス', 'オーバーヘッドプレス', 'アップライトロウ', 'ラットプルダウン', 'シーテッドロウ', 'スタンディングケーブルロウ', '懸垂',
      'ベントオーバーロウ', 'ワンハンドダンベルロウ', 'デッドリフト', 'バーベルスクワット', 'レッグプレス', 'ブルガリアンスクワット', 'ルーマニアンデッドリフト', 'ヒップスラスト'],
    isolation: ['ペックデックフライ', 'ダンベルフライ', 'レッグエクステンション', 'レッグカール'],
    small: ['ダンベルサイドレイズ', 'マシンラテラルレイズ', 'フェイスプル', 'ダンベルリアレイズ', 'ダンベルカール', 'ハンマーカール', 'EZバーカール', 'バーベルカール',
      'トライセプスプレスダウン', 'スカルクラッシャー', 'カーフレイズ', 'クランチ', 'レッグレイズ', 'アブローラー'],
  };
  const names = Object.values(expected).flat();
  assert.deepEqual([...names].sort(), Object.keys(DEFAULT_PARTS).sort(), '標準の種目を、もれなく確かめている');
  for (const [kind, list] of Object.entries(expected)) for (const name of list) assert.equal(kindOf(name), kind, name);
});

test('種類: 部位のない種目は、名前だけで決める', () => {
  assert.equal(kindOf('インクラインプレス', undefined), 'compound');
  assert.equal(kindOf('ケーブルクロス', undefined), 'isolation');
  assert.equal(kindOf('ダンベルフライ', undefined), 'isolation');
  assert.equal(kindOf('謎の種目', { primary: null, secondary: [] }), 'isolation');
});

test('種類: 補助が2つ以上なら compound。ただし「レイズ・フライ・カール・エクステンション」は compound にしない', () => {
  assert.equal(kindOf('ケーブルクロス', { primary: 'chest', secondary: ['delt_front', 'triceps'] }), 'compound');
  assert.equal(kindOf('ケーブルフライ', { primary: 'chest', secondary: ['delt_front', 'triceps'] }), 'isolation');
  assert.equal(kindOf('リアレイズ', { primary: 'delt_rear', secondary: ['upper_back', 'delt_side'] }), 'small');
});

test('道具: 名前で決める。「スミス」はマシン', () => {
  const expected = {
    barbell: ['ベンチプレス', 'オーバーヘッドプレス', 'ベントオーバーロウ', 'デッドリフト', 'EZバーカール', 'バーベルカール', 'スカルクラッシャー', 'バーベルスクワット',
      'ブルガリアンスクワット', 'ルーマニアンデッドリフト', 'ヒップスラスト'],
    dumbbell: ['ダンベルベンチプレス', 'ダンベルフライ', 'ダンベルショルダープレス', 'ダンベルサイドレイズ', 'ダンベルリアレイズ', 'ワンハンドダンベルロウ', 'ダンベルカール', 'ハンマーカール'],
    bodyweight: ['懸垂', 'チェストディップ', 'クランチ', 'レッグレイズ', 'アブローラー'],
    machine: ['スミスインクラインプレス', 'スミスショルダープレス', 'スミスベンチプレス', 'スミススクワット', 'チェストプレス', 'ラットプルダウン', 'シーテッドロウ', 'レッグプレス', 'カーフレイズ', '謎の種目'],
  };
  for (const [equipment, list] of Object.entries(expected)) for (const name of list) assert.equal(equipmentOf(name), equipment, name);
  for (const name of ['ＥＺバーカール', 'ezバーカール']) assert.equal(equipmentOf(name), 'barbell', '全角・小文字でも同じ');
});

test('刻み: 道具ごとの最初の値', () => {
  assert.equal(stepOf('ベンチプレス', []), 2.5);
  assert.equal(stepOf('ラットプルダウン', []), 5);
  assert.equal(stepOf('ダンベルカール', []), 2);
  assert.equal(stepOf('懸垂', []), 2.5);
});

test('刻み: 記録の重さの違いが最初の値より小さければ、それを使う', () => {
  assert.equal(stepOf('ラットプルダウン', daysOf('ラットプルダウン', 40, 47.5, 50)), 2.5);
  assert.equal(stepOf('ラットプルダウン', daysOf('ラットプルダウン', 50, 40, 47.5, 47.5)), 2.5, '記録の順番や、同じ重さのくり返しによらない');
  assert.equal(stepOf('ラットプルダウン', daysOf('ラットプルダウン', 40, 50)), 5, '違いが大きければ、最初の値のまま');
  assert.equal(stepOf('ダンベルカール', daysOf('ダンベルカール', 9, 10)), 1);
  assert.equal(stepOf('ベンチプレス', daysOf('ベンチプレス', 60, 60.3, 65)), 2.5, '0.5kg に満たない違いは、数え違いとみなす');
  assert.equal(stepOf('ベンチプレス', daysOf('ベンチプレス', 60, 60.5)), 0.5);
  assert.equal(stepOf('懸垂', daysOf('懸垂', 0, 1)), 2.5, '自重（0kg）との差は、刻みではない');
});

test('刻み: ユーザーが決めた値があれば、いつもそれ。使えない値なら無視する', () => {
  const days = daysOf('ラットプルダウン', 47.5, 50);
  assert.equal(stepOf('ラットプルダウン', days, 7.5), 7.5);
  assert.equal(stepOf('ラットプルダウン', [], 1), 1);
  for (const bad of [0, -2.5, NaN, Infinity, undefined]) assert.equal(stepOf('ラットプルダウン', days, bad), 2.5);
});

test('回数の帯: 目的 × 種類', () => {
  const table = {
    muscle: { compound: [6, 10], isolation: [8, 12], small: [10, 15] },
    strength: { compound: [3, 6], isolation: [6, 10], small: [8, 12] },
    tone: { compound: [10, 15], isolation: [10, 15], small: [12, 20] },
  };
  for (const [goal, kinds] of Object.entries(table)) for (const [kind, [lo, hi]] of Object.entries(kinds)) {
    assert.deepEqual(repRange(goal, kind, null), { lo, hi }, `${goal} ${kind}`);
    assert.deepEqual(repRange(goal, kind, lo), { lo, hi }, '帯の端なら、ずらさない');
    assert.deepEqual(repRange(goal, kind, hi), { lo, hi });
  }
});

test('回数の帯: いつもの回数が外れていれば、幅を変えずにずらす（下は3回まで、上は20回まで）', () => {
  assert.deepEqual(repRange('muscle', 'compound', 12), { lo: 8, hi: 12 });
  assert.deepEqual(repRange('muscle', 'compound', 5), { lo: 5, hi: 9 });
  assert.deepEqual(repRange('muscle', 'compound', 2), { lo: 3, hi: 7 });
  assert.deepEqual(repRange('muscle', 'isolation', 12.5), { lo: 9, hi: 13 }, '小数の中央値も、帯の中に入る');
  assert.deepEqual(repRange('muscle', 'compound', 5.5), { lo: 5, hi: 9 });
  assert.deepEqual(repRange('muscle', 'small', 30), { lo: 15, hi: 20 });
  assert.deepEqual(repRange('strength', 'compound', 1), { lo: 3, hi: 6 });
  assert.deepEqual(repRange('tone', 'small', 25), { lo: 12, hi: 20 });
  assert.deepEqual(repRange('muscle', 'compound', NaN), { lo: 6, hi: 10 });
});

test('回数の帯: 返した値を書きかえても、表は変わらない', () => {
  const r = repRange('muscle', 'compound', null);
  r.hi = 99;
  assert.deepEqual(repRange('muscle', 'compound', null), { lo: 6, hi: 10 });
});

test('休憩の長さ', () => {
  assert.deepEqual(['compound', 'isolation', 'small'].map(k => restSecFor('muscle', k)), [150, 90, 90]);
  assert.deepEqual(['compound', 'isolation', 'small'].map(k => restSecFor('strength', k)), [180, 120, 120]);
  assert.deepEqual(['compound', 'isolation', 'small'].map(k => restSecFor('tone', k)), [60, 45, 45]);
});
