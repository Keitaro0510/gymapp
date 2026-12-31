// 設定（src/settings.ts）のテスト。localStorage のない Node でも読み込めることも、ここで確かめている
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { initSettings, restSecOf, settingsStore, updateSettings } from '../src/settings.ts';

const DEFAULTS = { goal: 'muscle', goalChosen: false, weeklyGoal: 3, restSec: null, restByExercise: {}, stepByExercise: {}, sound: true, wakeLock: true };

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: k => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)); }, removeItem: k => { map.delete(k); },
    all: () => Object.fromEntries(map),
  };
}
/** 保存してある値から、アプリを開いたところ */
function open(initial) {
  const storage = fakeStorage(initial);
  initSettings(storage);
  return storage;
}
beforeEach(() => { initSettings(null); });

test('何も保存していなければ、最初の値。読むだけでは、何も書かない', () => {
  const storage = open();
  assert.deepEqual(settingsStore.get(), DEFAULTS);
  assert.deepEqual(storage.all(), {});
});

test('今までの版の設定を引き継ぐ（週の目標・休憩の長さ）', () => {
  open({ 'gym:weekly-goal': '5', gw_rest_sec: '120' });
  assert.deepEqual(settingsStore.get(), { ...DEFAULTS, weeklyGoal: 5, restSec: 120 });
});

test('保存した値は、開き直しても同じ', () => {
  const storage = open();
  const patch = { goal: 'strength', weeklyGoal: 4, restSec: 180, restByExercise: { スクワット: 240 }, stepByExercise: { ラットプルダウン: 2.5, カール: 1.25 }, sound: false, wakeLock: false };
  updateSettings(patch);
  const expected = { ...patch, goalChosen: true };
  assert.deepEqual(settingsStore.get(), expected);
  initSettings(storage);
  assert.deepEqual(settingsStore.get(), expected);
  assert.deepEqual(storage.all(), {
    'gym:goal': 'strength', 'gym:weekly-goal': '4', gw_rest_sec: '180', 'gym:rest-by-ex': '{"スクワット":240}',
    'gym:step-by-ex': '{"ラットプルダウン":2.5,"カール":1.25}', 'gym:sound': '0', 'gym:wake-lock': '0',
  });
});

test('変えたものだけを書く。ほかのキー（ログインや記録）には触らない', () => {
  const others = { 'money-app-auth': '{"access_token":"x"}', gw: '[]', gw_ex: '[]', 'gym:u1:outbox': '[]' };
  const storage = open(others);
  updateSettings({ sound: false });
  assert.deepEqual(storage.all(), { ...others, 'gym:sound': '0' });
});

test('壊れた値は、最初の値に戻す', () => {
  const broken = [
    { 'gym:goal': 'bulk', 'gym:weekly-goal': '0', gw_rest_sec: 'abc', 'gym:rest-by-ex': '{', 'gym:step-by-ex': '[1,2]', 'gym:sound': 'yes', 'gym:wake-lock': '' },
    { 'gym:goal': '', 'gym:weekly-goal': '3.5', gw_rest_sec: '', 'gym:rest-by-ex': 'null', 'gym:step-by-ex': '"x"' },
    { 'gym:weekly-goal': '8', gw_rest_sec: '-60', 'gym:rest-by-ex': '7' },
    { 'gym:weekly-goal': 'NaN', gw_rest_sec: '1e9' },
  ];
  for (const values of broken) {
    open(values);
    assert.deepEqual(settingsStore.get(), DEFAULTS, JSON.stringify(values));
  }
  open({ 'gym:rest-by-ex': '{"a":90,"b":"90","c":-1,"d":null,"e":99999}', 'gym:step-by-ex': '{"a":2.5,"b":0,"c":"x"}' });
  assert.deepEqual(settingsStore.get().restByExercise, { a: 90 }, '使える分だけ残す');
  assert.deepEqual(settingsStore.get().stepByExercise, { a: 2.5 });
});

test('目的: 自分で選んだら goalChosen。最初の値と同じ「筋肉」を選んでも、選んだことになる', () => {
  const storage = open();
  updateSettings({ goal: 'muscle' });
  assert.equal(settingsStore.get().goalChosen, true);
  assert.equal(storage.all()['gym:goal'], 'muscle');
  updateSettings({ sound: false });
  assert.equal(settingsStore.get().goalChosen, true);
  updateSettings({ goal: 'tone' });
  updateSettings({ goalChosen: false }); // 選んでいない状態に戻す
  assert.deepEqual([settingsStore.get().goal, settingsStore.get().goalChosen], ['muscle', false]);
  assert.equal('gym:goal' in storage.all(), false);
});

test('休憩の長さを null に戻すと、保存も消える（目的と種類から決める）', () => {
  const storage = open({ gw_rest_sec: '120' });
  updateSettings({ restSec: null });
  assert.equal(settingsStore.get().restSec, null);
  assert.deepEqual(storage.all(), {});
});

test('使えない値を渡しても、その項目だけ変えない', () => {
  const storage = open({ 'gym:weekly-goal': '4' });
  updateSettings({ goal: 'x', weeklyGoal: 9, restSec: NaN, restByExercise: null, sound: 'off', wakeLock: false });
  assert.deepEqual(settingsStore.get(), { ...DEFAULTS, weeklyGoal: 4, wakeLock: false });
  assert.deepEqual(storage.all(), { 'gym:weekly-goal': '4', 'gym:wake-lock': '0' });
  updateSettings({ weeklyGoal: undefined, stepByExercise: { a: 2.5, b: NaN } });
  assert.equal(settingsStore.get().weeklyGoal, 4);
  assert.deepEqual(settingsStore.get().stepByExercise, { a: 2.5 });
});

test('保存できない・読めない端末でも、画面の中では動く', () => {
  const fail = () => { throw new DOMException('no', 'QuotaExceededError'); };
  for (const storage of [null, { getItem: fail, setItem: fail, removeItem: fail }]) {
    initSettings(storage);
    assert.deepEqual(settingsStore.get(), DEFAULTS);
    updateSettings({ weeklyGoal: 6, restSec: null });
    assert.equal(settingsStore.get().weeklyGoal, 6);
  }
});

test('変えたら画面に知らせる。settingsStore.set で変えても保存され、目的を選んだことにはならない', () => {
  const storage = open();
  let calls = 0;
  const stop = settingsStore.subscribe(() => { calls++; });
  updateSettings({ weeklyGoal: 5 });
  settingsStore.set(s => ({ ...s, sound: false }));
  stop();
  updateSettings({ weeklyGoal: 6 });
  assert.equal(calls, 2);
  assert.deepEqual(storage.all(), { 'gym:weekly-goal': '6', 'gym:sound': '0' });
  assert.equal(settingsStore.get().goalChosen, false);
});

test('休憩の長さ: 種目ごと → 自分で決めた長さ → 目的と種類', () => {
  open();
  assert.equal(restSecOf('ベンチ', 'compound'), 150);
  assert.equal(restSecOf('カール', 'small'), 90);
  updateSettings({ goal: 'strength' });
  assert.equal(restSecOf('ベンチ', 'compound'), 180);
  updateSettings({ restSec: 100 });
  assert.equal(restSecOf('ベンチ', 'compound'), 100);
  updateSettings({ restByExercise: { ベンチ: 240 } });
  assert.deepEqual([restSecOf('ベンチ', 'compound'), restSecOf('カール', 'small'), restSecOf('constructor', 'small')], [240, 100, 100]);
});
