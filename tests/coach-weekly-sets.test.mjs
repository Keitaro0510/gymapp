// 部位ごとの週のセット数（src/coach/weekly-sets.ts）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAND_LABEL, hasTarget, weeklySets } from '../src/coach/weekly-sets.ts';
import { DEFAULT_PARTS, MUSCLES } from '../src/muscles.ts';
import { NOW, ODD_PARTS, PARTS, badValue, daysAgo, oddLog, sampleLog, set, shuffled, times } from './sample-log.mjs';

const of = (workouts, muscle, days, now = NOW) => weeklySets(workouts, PARTS, now, days).find(m => m.muscle === muscle);

test('主の部位は1、補助は0.5で数える。15部位が一覧の順に全部入る', () => {
  const r = weeklySets([daysAgo(1, times(4, 'ベンチプレス'))], PARTS, NOW);
  assert.deepEqual(r.map(m => m.muscle), MUSCLES.map(m => m.id));
  const n = Object.fromEntries(r.map(m => [m.muscle, m.sets]));
  assert.deepEqual([n.chest, n.delt_front, n.triceps, n.lats], [4, 2, 2, 0]);
});

test('今日を含む7日。端末の日付で数える（時刻は見ない）', () => {
  const bench = [set('ベンチプレス', 60, 10)];
  assert.equal(of([daysAgo(6, bench, { hour: 0, minute: 0 })], 'chest').sets, 1, '6日前の0時は入る');
  assert.equal(of([daysAgo(7, bench, { hour: 23, minute: 59 })], 'chest').sets, 0, '7日前は入らない');
  assert.equal(of([daysAgo(0, bench, { hour: 23, minute: 59 })], 'chest').sets, 1, '今日の遅い時刻も入る');
  assert.equal(of([daysAgo(-1, bench, { hour: 0, minute: 0 })], 'chest').sets, 0, '明日の記録は数えない');
});

test('帯: 4未満は少なめ、10未満は維持〜ゆっくり、20以下は目安の範囲、20より多いと多め', () => {
  const band = n => of([daysAgo(1, times(n, 'ベンチプレス'))], 'chest').band;
  assert.deepEqual([0, 3, 4, 9, 10, 20, 21].map(band), ['low', 'low', 'maintain', 'maintain', 'range', 'range', 'high']);
  // 0.5 の境目: 補助だけの三頭で確かめる
  const sub = n => of([daysAgo(1, times(n, 'ベンチプレス'))], 'triceps').band;
  assert.deepEqual([7, 8, 19, 20, 40, 41].map(sub), ['low', 'maintain', 'maintain', 'range', 'range', 'high']);
  assert.deepEqual(BAND_LABEL, { low: '少なめ', maintain: '維持〜ゆっくり', range: '目安の範囲', high: '多め' });
});

test('脊柱起立筋には、週のセット数の目安を出さない（セット数は数える）', () => {
  assert.deepEqual(MUSCLES.filter(m => !hasTarget(m.id)).map(m => m.id), ['erector']);
  assert.equal(weeklySets([daysAgo(1, times(3, 'デッドリフト'))], new Map(Object.entries(DEFAULT_PARTS)), NOW).find(m => m.muscle === 'erector').sets, 1.5);
});

test('days=28 なら、4週の平均（1週あたり）', () => {
  const log = [daysAgo(1, times(10, 'ベンチプレス')), daysAgo(8, times(10, 'ベンチプレス')), daysAgo(20, times(12, 'ベンチプレス')), daysAgo(27, times(8, 'ベンチプレス')), daysAgo(28, times(50, 'ベンチプレス'))];
  assert.deepEqual([of(log, 'chest', 28).sets, of(log, 'chest', 28).band], [10, 'range']);
  assert.equal(of(log, 'chest').sets, 10, '指定しなければ直近7日');
  for (const days of [0, -5, NaN]) assert.equal(of(log, 'chest', days).sets, 10, 'おかしな日数は、7日とみなす');
});

test('渡す順番が変わっても同じ答え。変わったデータでも落ちない', () => {
  const log = sampleLog();
  assert.deepEqual(weeklySets(shuffled(log), PARTS, NOW), weeklySets(log, PARTS, NOW));
  assert.ok(weeklySets([], PARTS, NOW).every(m => m.sets === 0 && m.band === 'low'));
  const odd = Object.fromEntries(weeklySets(oddLog(), ODD_PARTS, NOW).map(m => [m.muscle, m.sets]));
  assert.equal(badValue(odd), null);
  assert.deepEqual([odd.chest, odd.lats, odd.biceps], [2, 2, 1], '0kg の懸垂も1セット。3日後のベンチプレスは入らない');
  const old = Object.fromEntries(weeklySets(oddLog(), ODD_PARTS, NOW, 14).map(m => [m.muscle, m.sets]));
  assert.equal(old.biceps, 1, '消した種目の過去の記録も数える（懸垂の補助 1 ＋ 昔の種目 1 を、2週で割る）');
});
