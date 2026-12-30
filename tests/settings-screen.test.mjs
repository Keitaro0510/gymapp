// 設定の画面の計算（src/screens/settings/ の .ts）のテスト。画面の動きは tests/screens/settings.spec.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBackup, parseBackup } from '../src/backup.ts';
import { applyChanges } from '../src/data.ts';
import { importChanges, newWorkouts, rowsToView } from '../src/gym-rows.ts';
import { averageDays, importPlan, syncSummary } from '../src/screens/settings/summary.ts';

const set = (ex, kg, reps, rpe = null, note = '') => ({ ex, kg, reps, rpe, note });
const w = (date, ...sets) => ({ date: new Date(date).toISOString(), sets });

test('週の平均: 終わった4週で数える（今週は途中なので入れない）。始めたばかりなら、始めた週から', () => {
  const now = new Date(2026, 11, 31, 12); // 木曜。今週は 12/28 から
  const day = (m, d) => w(new Date(2026, m - 1, d, 19), set('a', 10, 10));
  assert.equal(averageDays([], now), null);
  assert.equal(averageDays([day(12, 29), day(12, 30)], now), null, '今週だけなら、まだ出さない');
  assert.equal(averageDays([day(12, 21), day(12, 23), day(12, 25), day(12, 14)], now), 2, '始めた週から2週で割る');
  const four = [11, 11, 12, 12].flatMap((m, i) => [day(m, [23, 30, 7, 14][i]), day(m, [25, 30, 9, 16][i])]);
  assert.equal(averageDays([...four, day(12, 21), day(10, 1)], now), 1.5, '30日の2回は1日');
  assert.equal(averageDays([day(6, 1)], now), 0, 'しばらく休んでいた');
});

const backup = (workouts, exercises) => parseBackup(JSON.stringify(buildBackup(workouts, exercises, new Date(2026, 11, 31))));
const now = { workouts: [w('2026-12-01T19:00', set('ベンチ', 60, 10, 8))], exercises: ['ベンチ', 'スクワット'] };

test('読み込む前の見積もり: 足す記録と種目だけを数える。同じ記録は数えない', () => {
  const file = backup([w('2026-12-01T19:00', set('ベンチ', 60, 10, '8')), w('2026-12-05T19:00', set('ベンチ', 60, 11)), w('2026-12-03T19:00', set('懸垂', 0, 8))], ['ベンチ', '懸垂', '懸垂']);
  assert.deepEqual(importPlan(now, file), { workouts: 2, exercises: 1, from: new Date('2026-12-03T19:00'), to: new Date('2026-12-05T19:00') });
  assert.deepEqual(importPlan(now, backup(now.workouts, now.exercises)), { workouts: 0, exercises: 0, from: null, to: null });
  assert.deepEqual(importPlan(now, parseBackup('{"workouts":[]}')), { workouts: 0, exercises: 0, from: null, to: null });
});

test('読み込む前の見積もり: 読めないファイル・記録の形でないファイルは、理由を伝えて断る', () => {
  assert.throws(() => importPlan(now, parseBackup('これは JSON ではない')), /^Error: ファイルを読み込めませんでした$/);
  for (const text of ['[]', '{"app":"ほかのアプリ"}', '{"workouts":[{}]}', '{"workouts":[null]}', '{"workouts":[{"date":"x","sets":[]}]}', '{"workouts":[{"date":"2026-12-01","sets":[null]}]}', '{"workouts":[],"exercises":[1]}']) {
    assert.throws(() => importPlan(now, parseBackup(text)), /^Error: バックアップ形式が正しくありません$/, text);
  }
  const bad = kg => parseBackup(JSON.stringify({ workouts: [{ date: '2026-12-01T00:00:00Z', sets: [{ ex: 'ベンチ', kg, reps: 5 }] }] }));
  assert.throws(() => importPlan(now, bad(-1)), /重量が範囲外です（ベンチ/);
  assert.equal(importPlan(now, bad(60)).workouts, 1, 'RPE やメモのない古い形も読める');
});

test('書き出し → 読み込みで、記録も種目も二重にならない（所要時間・RPE・メモ・0kg・消した種目も戻る）', () => {
  let n = 0;
  const newId = () => `id-${++n}`;
  const original = [
    { ...w('2026-12-05T19:00', set('ベンチ', 62.5, 8, 8.5, '最後はゆっくり'), set('懸垂', 0, 9)), durationSec: 3000 },
    w('2026-12-05T07:00', set('消した種目', 20, 12)),
    w('2026-12-01T19:00', set('ベンチ', 60, 10)),
  ];
  const file = backup(original, ['ベンチ', '懸垂']);
  let rows = {};
  for (let i = 0; i < 2; i++) { // 2回読み込む
    const news = newWorkouts(rowsToView(rows).workouts, file.workouts);
    assert.equal(news.length, i ? 0 : 3);
    for (const changes of importChanges(rows, news, file.exercises, new Date(2026, 11, 31), newId)) rows = applyChanges(rows, changes, '');
  }
  const view = rowsToView(rows);
  assert.deepEqual(view.exercises, ['ベンチ', '懸垂']);
  assert.deepEqual(backup(view.workouts, view.exercises).workouts, file.workouts);
  assert.deepEqual(importPlan(view, file), { workouts: 0, exercises: 0, from: null, to: null });
});

test('同期の状態: いちばん伝えたいことを1つ', () => {
  const s = { outbox: [], remoteReady: true, sending: false, loadingRemote: false, sendBlocked: null, server: { loadedAt: '2026-12-31T03:00:00Z' } };
  assert.equal(syncSummary(s).kind, 'saved');
  assert.equal(syncSummary({ ...s, outbox: [1, 2] }).kind, 'waiting');
  assert.match(syncSummary({ ...s, outbox: [1, 2] }).text, /2件/);
  assert.equal(syncSummary({ ...s, outbox: [1], sending: true }).kind, 'sending');
  assert.equal(syncSummary({ ...s, outbox: [1], sendBlocked: 'conflict' }).kind, 'stopped');
  assert.equal(syncSummary({ ...s, remoteReady: false }).kind, 'copy', '起動してから、まだサーバーから読めていない');
  assert.equal(syncSummary({ ...s, remoteReady: false, loadingRemote: true }).kind, 'loading');
  assert.equal(syncSummary({ ...s, remoteReady: false, server: null }).kind, 'none');
});
