// 分析の画面に出す数字（src/screens/analysis/data.ts）。架空の記録だけを使う
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bestIn, compareRows, cumulative, exerciseSeries, firstVisible, growthOf, heatDays, muscleRows, recapEntries, recordsOf, shareOf, windowOf,
} from '../src/screens/analysis/data.ts';
import { bestSeries, comparePeriods, currentBest, dailyVolumes, dayKey, formatDiff, muscleGaps, overallTotals, recentRecords, sinceMonths } from '../src/stats.ts';
import { groupShares, muscleLoadRange, muscleShares } from '../src/load.ts';
import { badValue, daysAgo, EXERCISES, NOW, ODD_PARTS, oddLog, PARTS, sampleLog, set, shuffled, times } from './sample-log.mjs';

const LOG = sampleLog();

// ---------- 種目ごとの推移 ----------

test('最高重量の推移: 日ごとの最高・今の最高・更新の一覧が、今までの計算と同じ', () => {
  for (const { name } of EXERCISES) {
    const old = bestSeries(LOG, name), s = exerciseSeries(LOG, name);
    if (old.every(p => p.kg === 0)) continue; // 自重だけの種目は、下のテスト
    assert.equal(s.unit, 'kg');
    assert.deepEqual(s.days.map(d => [d.date.getTime(), d.kg, d.reps, d.pr]), old.map(p => [p.date.getTime(), p.kg, p.reps, p.pr]), name);
    assert.equal(s.days[s.best]?.date.getTime(), currentBest(old)?.date.getTime(), `${name}: 今の最高を出した日`);
    assert.deepEqual(recordsOf(s, 5).map(d => [d.date.getTime(), d.kg, d.reps, d.gain]), recentRecords(old, 5).map(r => [r.point.date.getTime(), r.point.kg, r.point.reps, r.gain]), name);
  }
});

test('0kg だけの種目は、回数の推移にする（重さは全部 0 で、線にならないため）', () => {
  const log = [daysAgo(1, times(3, '懸垂', 0, 9)), daysAgo(4, [set('懸垂', 0, 10), set('懸垂', 0, 7)]), daysAgo(8, times(3, '懸垂', 0, 8))];
  const s = exerciseSeries(log, '懸垂');
  assert.equal(s.unit, '回');
  assert.deepEqual(s.days.map(d => d.v), [8, 10, 9]);
  assert.deepEqual(s.days.map(d => d.pr), [false, true, false]);
  assert.equal(s.best, 1);
  assert.deepEqual(recordsOf(s, 5).map(d => [d.reps, d.gain]), [[10, 2]]);
  // 1回でも重りを付けたら、重さの推移
  assert.equal(exerciseSeries([daysAgo(0, [set('懸垂', 5, 6)]), ...log], '懸垂').unit, 'kg');
});

test('推移: 記録なし・1件・同じ値だけ・日付が読めない記録でも、おかしな値を出さない', () => {
  assert.deepEqual(exerciseSeries([], 'ベンチプレス').days, []);
  assert.equal(exerciseSeries([], 'ベンチプレス').best, -1);
  const one = exerciseSeries([daysAgo(3, times(3, 'ベンチプレス', 60, 8))], 'ベンチプレス');
  assert.deepEqual([one.days.length, one.best, one.days[0].pr], [1, 0, false]);
  const flat = exerciseSeries([1, 4, 8].map(d => daysAgo(d, times(3, 'ベンチプレス', 60, 8))), 'ベンチプレス');
  assert.deepEqual([flat.best, recordsOf(flat, 5)], [0, []]);
  const broken = exerciseSeries([{ date: 'こわれた日付', sets: times(1, 'ベンチプレス') }, daysAgo(1, times(1, 'ベンチプレス'))], 'ベンチプレス');
  assert.equal(broken.days.length, 1);
  for (const s of [one, flat, broken]) assert.equal(badValue(s), null);
});

test('3か月の範囲: 今までの「直近3か月」と同じ日から。最高は、その範囲の中で選ぶ', () => {
  const { days } = exerciseSeries(LOG, 'ベンチプレス');
  const from = firstVisible(days, '3m', NOW);
  assert.equal(days.length - from, sinceMonths(bestSeries(LOG, 'ベンチプレス'), NOW, 3).length);
  assert.equal(firstVisible(days, 'all', NOW), 0);
  const old = exerciseSeries([daysAgo(200, times(1, 'ベンチプレス', 80)), daysAgo(20, times(1, 'ベンチプレス', 60)), daysAgo(10, times(1, 'ベンチプレス', 62.5))], 'ベンチプレス').days;
  assert.equal(bestIn(old, 0), 0);
  assert.equal(bestIn(old, firstVisible(old, '3m', NOW)), 2);
  assert.equal(bestIn(old, 3), -1, 'その範囲に記録がない');
});

test('見せる期間: 右の端は今日。3か月より前の記録があれば、左の端はちょうど3か月前', () => {
  const today = new Date(2026, 11, 30).getTime();
  const long = exerciseSeries([daysAgo(200, times(1, 'ベンチプレス')), daysAgo(5, times(1, 'ベンチプレス'))], 'ベンチプレス').days;
  assert.deepEqual(windowOf(long, '3m', NOW), { from: new Date(2026, 8, 30).getTime(), to: today });
  assert.deepEqual(windowOf(long, 'all', NOW), { from: long[0].date.getTime(), to: today });
  const short = exerciseSeries([daysAgo(20, times(1, 'ベンチプレス')), daysAgo(5, times(1, 'ベンチプレス'))], 'ベンチプレス').days;
  assert.deepEqual(windowOf(short, '3m', NOW), { from: short[0].date.getTime(), to: today }, '始めて3か月たっていなければ、最初の記録から');
  const stopped = exerciseSeries([daysAgo(400, times(1, 'ベンチプレス')), daysAgo(300, times(1, 'ベンチプレス'))], 'ベンチプレス').days;
  assert.equal(windowOf(stopped, 'all', NOW).to, stopped[1].date.getTime(), 'ずっと前にやめた種目は、最後の記録まで（線が左に押しつぶされない）');
  const future = exerciseSeries([daysAgo(3, times(1, 'ベンチプレス')), daysAgo(-3, times(1, 'ベンチプレス'))], 'ベンチプレス').days;
  assert.equal(windowOf(future, 'all', NOW).to, future[1].date.getTime(), '先の日付の記録も、見える所に入る');
});

// ---------- 伸び ----------

test('伸び: 直近4回の最高の重さと、その前の4回との差。同じ重さなら、回数の差', () => {
  const log = (kgs, reps = kgs.map(() => 8), ex = 'ベンチプレス') => kgs.map((kg, i) => daysAgo((kgs.length - i) * 4, times(3, ex, kg, reps[i])));
  assert.deepEqual(growthOf(log([60, 60, 62.5, 62.5, 62.5, 65, 65, 67.5]), 'ベンチプレス'), { gain: 5, unit: 'kg', from: '62.5kg', to: '67.5kg' });
  assert.deepEqual(growthOf(log([60, 60, 60, 60, 60, 60, 60, 60], [8, 8, 8, 9, 9, 10, 10, 11]), 'ベンチプレス'), { gain: 2, unit: '回', from: '60kg × 9回', to: '60kg × 11回' });
  assert.deepEqual(growthOf(log([0, 0, 0, 0, 0, 0, 0, 0], [5, 5, 6, 6, 7, 7, 8, 8], '懸垂'), '懸垂'), { gain: 2, unit: '回', from: '自重 × 6回', to: '自重 × 8回' });
  assert.equal(growthOf(log([60, 60, 60, 60, 60, 60, 60, 60]), 'ベンチプレス'), null, '同じなら、伸びとは書かない');
  assert.equal(growthOf([], 'ベンチプレス'), null);
  assert.equal(growthOf(log([60, 62.5]), 'ベンチプレス'), null, '比べる前の4回がない');
});

// ---------- 量 ----------

test('前の期間との比較: 4つの値と差は、今までの計算と同じ。part は、前を 1 としたときの割合', () => {
  for (const kind of ['week', 'month']) {
    const c = comparePeriods(LOG, kind, NOW), rows = compareRows(c);
    assert.deepEqual(rows.map(r => [r.cur, r.prev]), [[c.cur.days, c.prev.days], [c.cur.totalWeight, c.prev.totalWeight], [c.cur.totalSets, c.prev.totalSets], [c.cur.prCount, c.prev.prCount]]);
    assert.deepEqual(rows.map(r => r.diff), rows.map(r => formatDiff(r.id === 'volume' ? 'volume' : 'count', r.cur, r.prev).replace('-', '−')));
    assert.equal(badValue(rows), null);
  }
  const from = (cur, prev) => compareRows({ cur: { days: cur, totalWeight: cur * 100, totalSets: cur, prCount: 0 }, prev: { days: prev, totalWeight: prev * 100, totalSets: prev, prCount: 0 } });
  assert.deepEqual(from(3, 2).map(r => r.part), [1.5, 1.5, 1.5, 0]);
  assert.deepEqual(from(3, 0).map(r => [r.part, r.diff]), [[2, '+3'], [2, ''], [2, '+3'], [0, '±0']], '前が 0 なら、割合は出さない');
  assert.deepEqual(from(0, 3).map(r => [r.part, r.diff]), [[0, '−3'], [0, '−100.0%'], [0, '−3'], [0, '±0']]);
});

// ---------- 1年の濃淡 ----------

test('1年の濃淡: 52週。自重だけの日も「記録あり」。先の日は future', () => {
  const log = [daysAgo(1, times(3, 'クランチ', 0, 20)), daysAgo(2, times(4, 'ベンチプレス', 60, 10)), daysAgo(9, times(1, 'ベンチプレス', 60, 10))];
  const cells = heatDays(log, NOW);
  assert.equal(cells.length, 52 * 7);
  const on = days => cells.find(c => dayKey(c.date) === dayKey(new Date(2026, 11, 30 - days)));
  assert.deepEqual([on(1).trained, on(1).volume, on(1).sets, on(1).level > 0], [true, 0, 3, true]);
  assert.deepEqual([on(2).level, on(2).volume, on(2).sets], [5, 2400, 4]);
  assert.ok(on(9).level < on(2).level && on(9).level >= 1);
  assert.deepEqual([on(3).trained, on(3).level], [false, 0]);
  assert.equal(on(0).future, false);
  assert.equal(on(-1).future, true);
  assert.deepEqual([cells[0].col, cells[0].row, cells[0].date.getDay()], [0, 0, 1], '左上は、月曜');
});

test('1年の濃淡: 日ごとのボリュームは、今までの計算と同じ', () => {
  const daily = dailyVolumes(LOG);
  for (const c of heatDays(LOG, NOW)) assert.equal(c.volume, daily.get(dayKey(c.date)) ?? 0);
  assert.ok(heatDays([], NOW).every(c => c.level === 0 && !c.trained));
});

// ---------- 部位 ----------

test('部位: 15部位が決まった順。最後にやった日と割合は、今までの計算と同じ', () => {
  const rows = muscleRows(LOG, PARTS, NOW);
  assert.equal(rows.length, 15);
  const gaps = new Map(muscleGaps(LOG, PARTS, NOW).map(g => [g.muscle, g.days]));
  for (const r of rows) assert.equal(r.days, gaps.get(r.muscle), r.label);
  assert.deepEqual(rows.filter(r => r.aided).map(r => r.days), rows.filter(r => r.aided).map(() => null), '「補助だけ」は、主の部位としての記録がない所だけ');
  const bench = muscleRows([daysAgo(20, times(3, 'ベンチプレス'))], PARTS, NOW);
  assert.deepEqual(bench.filter(r => r.days !== null || r.aided).map(r => [r.muscle, r.days, r.aided]), [['chest', 20, false], ['delt_front', null, true], ['triceps', null, true]]);
  for (const kind of ['week', 'month']) {
    const from = kind === 'week' ? new Date(2026, 11, 28) : new Date(2026, 11, 1);
    const load = muscleLoadRange(LOG, PARTS, from, new Date(2026, 11, 31));
    const share = shareOf(LOG, PARTS, kind, NOW);
    assert.deepEqual(share.groups, groupShares(load));
    assert.deepEqual([...share.muscles], [...muscleShares(load)]);
    assert.deepEqual(share.unset, load.unset);
  }
});

test('部位: 未設定・消した種目・自重でも、おかしな値を出さない', () => {
  for (const [log, parts] of [[[], new Map()], [LOG, new Map()], [oddLog(), ODD_PARTS], [shuffled(oddLog()), ODD_PARTS]]) {
    assert.equal(badValue(muscleRows(log, parts, NOW).map(r => ({ ...r, days: r.days ?? 0 }))), null);
    for (const kind of ['week', 'month']) assert.equal(badValue(shareOf(log, parts, kind, NOW)), null);
  }
  assert.deepEqual(shareOf(oddLog(), ODD_PARTS, 'month', NOW).unset, ['部位のない種目', '知らない種目']);
});

// ---------- 全期間 ----------

test('積み上げ: 最後の値が、今までの全期間の合計と同じ。日ごとに1点で、下がらない', () => {
  const c = cumulative(LOG), t = overallTotals(LOG), end = c[c.length - 1];
  assert.deepEqual([end.volume, end.sets, end.sessions], [t.volume, t.sets, t.sessions]);
  assert.equal(new Set(c.map(p => p.date.getTime())).size, c.length);
  for (let i = 1; i < c.length; i++) assert.ok(c[i].volume >= c[i - 1].volume && c[i].date > c[i - 1].date);
  assert.deepEqual(cumulative([]), []);
  assert.equal(badValue(cumulative(oddLog())), null);
  assert.deepEqual(cumulative(shuffled(LOG)), c, '記録の並びに頼らない');
});

test('ふり返りの入口: 記録のある月と年だけ。年の初めは、去年のふり返りも開ける', () => {
  assert.deepEqual(recapEntries(LOG, NOW), [
    { period: 'year', start: '2026-01-01', label: '2026年のふり返り' },
    { period: 'month', start: '2026-12-01', label: '12月のふり返り' },
  ]);
  const jan = new Date(2027, 0, 3, 10);
  assert.deepEqual(recapEntries(LOG, jan).map(e => e.start), ['2026-01-01', '2026-12-01'], '1月に記録がなければ、去年と12月');
  assert.deepEqual(recapEntries([daysAgo(1, times(1, 'ベンチプレス'), { now: jan }), ...LOG], jan).map(e => e.start), ['2026-01-01', '2027-01-01']);
  assert.deepEqual(recapEntries([], NOW), []);
  assert.deepEqual(recapEntries([daysAgo(500, times(1, 'ベンチプレス'))], NOW), [], '去年より前の記録だけなら、出さない');
});
