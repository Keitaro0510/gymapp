// 体の光り方・水とヒートマップの濃さ（src/coach/effort.ts）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayEfforts, effortLevels, setEffort, typicalSetVolume } from '../src/coach/effort.ts';
import { NOW, ODD_PARTS, PARTS, badValue, daysAgo, oddLog, sampleLog, set, shuffled, times } from './sample-log.mjs';

const day = n => new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + n);
const today = (workouts, parts = PARTS) => effortLevels(workouts, parts, day(0), day(1));

test('ふだんの1セット: 重さのあるセットの 重さ×回数 の中央値。なければ 300', () => {
  assert.equal(typicalSetVolume([]), 300);
  assert.equal(typicalSetVolume([daysAgo(1, times(5, 'クランチ', 0, 20))]), 300, '自重だけの人');
  assert.equal(typicalSetVolume([daysAgo(1, [set('a', 10, 10), set('a', 20, 10), set('a', 100, 10), set('b', 0, 30)])]), 200, '0kg は入れない');
  assert.equal(typicalSetVolume([daysAgo(1, [set('a', 10, 10)]), daysAgo(3, [set('a', 20, 10)])]), 150, '偶数なら、真ん中2つの平均');
});

test('1セットの濃さ: 重さがあれば 重さ×回数。自重は、ふだんの1セットと同じ。回数 0 は 0', () => {
  assert.equal(setEffort(set('ベンチプレス', 62.5, 8), 300), 500);
  assert.equal(setEffort(set('クランチ', 0, 20), 300), 300);
  assert.equal(setEffort(set('クランチ', 0, 0), 300), 0);
  assert.equal(setEffort(set('ベンチプレス', 60, 0), 300), 0);
});

test('日ごとの濃さ: YYYY-MM-DD。自重だけの日も、記録があれば必ず 0 より大きい', () => {
  const d = dayEfforts([
    daysAgo(0, [set('ベンチプレス', 50, 10)], { hour: 9 }), daysAgo(0, [set('ベンチプレス', 50, 6)], { hour: 20 }),
    daysAgo(2, times(3, 'クランチ', 0, 20)),
    daysAgo(4, []), daysAgo(5, [set('ベンチプレス', 60, 0)]),
    { date: new Date(2026, 0, 5, 0, 1).toISOString(), sets: [set('ベンチプレス', 40, 10)] },
  ]);
  assert.equal(d.get('2026-12-30'), 800, '同じ日の2回は足す');
  assert.equal(d.get('2026-12-28'), 3 * 400, '自重だけの日。ふだんの1セットは 300・400・500 の真ん中');
  assert.ok(d.get('2026-12-26') > 0 && d.get('2026-12-25') > 0, 'セットのない記録・回数 0 だけの日も、記録のある日');
  assert.equal(d.get('2026-01-05'), 400, '月と日は2けた。端末の日付');
  assert.equal(d.has('2026-12-29'), false, '記録のない日は入らない');
  assert.equal(d.size, 5);
});

test('部位ごとの濃さ: 主1・補助0.5。いちばん濃い部位が 1。クランチだけの日も腹が光る', () => {
  const bench = today([daysAgo(0, times(3, 'ベンチプレス'))]);
  assert.deepEqual(bench, { chest: 1, delt_front: 0.5, triceps: 0.5 });
  assert.deepEqual(today([daysAgo(0, times(3, 'クランチ', 0, 20))]), { abs: 1 });
  const both = today([daysAgo(0, [...times(2, 'ベンチプレス', 60, 10), ...times(1, 'クランチ', 0, 20)])]);
  assert.deepEqual([both.chest, both.abs], [1, 0.5], '胸 600×2、腹はふだんの1セット 600');
});

test('範囲は [start, end)。ふだんの1セットは、渡した記録の全部から決める', () => {
  const log = [daysAgo(0, times(1, 'クランチ', 0, 20)), daysAgo(1, times(1, 'ベンチプレス', 100, 10)), daysAgo(-1, times(9, 'バーベルスクワット'))];
  assert.deepEqual(today(log), { abs: 1 });
  // ふだんの1セットは 600（全部のセットの真ん中）。範囲の外の記録（明日のスクワット）も、ここには入る
  assert.deepEqual(effortLevels(log, PARTS, day(-1), day(1)), { abs: 0.6, chest: 1, delt_front: 0.5, triceps: 0.5 });
  assert.deepEqual(effortLevels(log, PARTS, day(-10), day(-5)), {}, '記録のない期間は空');
});

test('渡す順番が変わっても同じ答え。変わったデータでも落ちない', () => {
  const log = sampleLog();
  assert.equal(typicalSetVolume(shuffled(log)), typicalSetVolume(log));
  assert.deepEqual([...dayEfforts(shuffled(log))].sort(), [...dayEfforts(log)].sort());
  assert.equal(dayEfforts(log).size, 45);
  const odd = effortLevels(oddLog(), ODD_PARTS, day(-10), day(1));
  assert.equal(badValue(odd), null);
  assert.ok(odd.lats > 0 && odd.chest > 0 && !('quads' in odd));
  assert.equal(badValue(dayEfforts(oddLog())), null);
  assert.deepEqual(today([daysAgo(0, times(3, '部位のない種目'))], ODD_PARTS), {});
  assert.equal(dayEfforts([{ date: 'こわれた日時', sets: [] }]).size, 0);
});
