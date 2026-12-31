// 種目ごとの1日ずつのまとめ（src/coach/history.ts）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { e1rm, exerciseDays, kgText, mainWeight, median, roundTo, usualReps } from '../src/coach/history.ts';

const set = (ex, kg, reps, rpe = null) => ({ ex, kg, reps, rpe, note: '' });
const at = (y, m, d, h = 19, min = 0) => new Date(y, m - 1, d, h, min).toISOString(); // m は 1 始まり。端末の時刻
const ymd = d => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

test('推定1RM: 重さ×(1+回数/30)。1回はそのまま。自重・0回・13回以上は出さない', () => {
  assert.equal(e1rm(100, 1), 100);
  assert.equal(e1rm(60, 10), 80);
  assert.equal(e1rm(60, 12), 84);
  assert.equal(e1rm(60, 13), null);
  assert.equal(e1rm(0, 10), null);
  assert.equal(e1rm(-5, 10), null);
  assert.equal(e1rm(60, 0), null);
  for (const [kg, reps] of [[NaN, 5], [60, NaN], [Infinity, 5], [undefined, 5]]) assert.equal(e1rm(kg, reps), null);
});

test('刻みに切り下げる。小数の計算の誤差で、1つ下の刻みに落ちない', () => {
  assert.equal(roundTo(61.7, 2.5), 60);
  assert.equal(roundTo(62.5, 2.5), 62.5);
  assert.equal(roundTo(70 * 0.9, 1), 63);
  assert.equal(roundTo(50 * 1.1, 5), 55, '50×1.1 は 55.00000000000001');
  assert.equal(roundTo(1.1 * 3, 1.1), 3.3, '3.3000000000000003 のような端数を残さない');
  assert.equal(roundTo(3 - 1e-12, 0.5), 3, '2.999999… は 3 とみなす');
  assert.equal(roundTo(1.8, 2), 0);
  assert.equal(roundTo(23.75, 1.25), 23.75);
});

test('刻みに切り下げる: 使えない値でも NaN にしない', () => {
  assert.equal(roundTo(NaN, 2.5), 0);
  assert.equal(roundTo(-10, 2.5), 0);
  assert.equal(roundTo(61.7, 0), 61.7, '刻みがなければ、そのまま');
  assert.equal(roundTo(61.7, NaN), 61.7);
});

test('本番のセット: その日の最高の重さの80%以上。ウォームアップは入らない', () => {
  const [d] = exerciseDays([{ date: at(2026, 11, 2), sets: [set('ベンチ', 40, 10), set('ベンチ', 60, 8), set('ベンチ', 60, 7)] }], 'ベンチ');
  assert.equal(d.topKg, 60);
  assert.deepEqual(d.working.map(s => s.kg), [60, 60]);
  assert.equal(d.sets.length, 3, 'sets には全部入る');
  assert.equal(d.e1rm, 76, '60×8 → 76。40×10 では計算しない');
  assert.equal(d.medianReps, 7.5);
  const [edge] = exerciseDays([{ date: at(2026, 11, 2), sets: [set('ベンチ', 50, 8), set('ベンチ', 62.5, 8), set('ベンチ', 49.5, 8)] }], 'ベンチ');
  assert.deepEqual(edge.working.map(s => s.kg), [50, 62.5], 'ちょうど80%は入る');
});

test('古い順に、1日1つ。渡された順番に頼らない。同じ日の2回は、時刻の順につなげて1日にする', () => {
  const workouts = [
    { date: at(2026, 11, 9, 20), sets: [set('ベンチ', 62.5, 5)] }, // 同じ日の2回目
    { date: at(2026, 11, 20), sets: [set('ベンチ', 65, 8), set('スクワット', 100, 5)] },
    { date: at(2026, 11, 2), sets: [set('ベンチ', 60, 8)] },
    { date: at(2026, 11, 9, 8), sets: [set('ベンチ', 60, 10), set('ベンチ', 60, 9)] },
    { date: at(2026, 11, 5), sets: [set('スクワット', 95, 5)] },
  ];
  const copy = structuredClone(workouts);
  const days = exerciseDays(workouts, 'ベンチ');
  assert.deepEqual(days.map(d => ymd(d.date)), ['2026-11-2', '2026-11-9', '2026-11-20']);
  assert.deepEqual(days[1].sets.map(s => [s.kg, s.reps]), [[60, 10], [60, 9], [62.5, 5]]);
  assert.equal(days[1].topKg, 62.5);
  assert.equal(days[1].date.getHours(), 0, '日付は、端末の日付の0時');
  assert.deepEqual(workouts, copy, '渡した記録を変えない');
  assert.deepEqual(exerciseDays([...workouts].reverse(), 'ベンチ'), days, '並びが違っても同じ結果');
});

test('日をまたぐ時刻: 23:50 と 0:10 は別の日', () => {
  const days = exerciseDays([
    { date: at(2026, 11, 3, 0, 10), sets: [set('ベンチ', 60, 8)] },
    { date: at(2026, 11, 2, 23, 50), sets: [set('ベンチ', 57.5, 8)] },
  ], 'ベンチ');
  assert.deepEqual(days.map(d => [ymd(d.date), d.topKg]), [['2026-11-2', 57.5], ['2026-11-3', 60]]);
});

test('RPE: 文字も数にする。空・null・範囲の外は数えない。1つもなければ null', () => {
  const one = (...rpes) => exerciseDays([{ date: at(2026, 11, 2), sets: rpes.map(r => set('ベンチ', 60, 8, r)) }], 'ベンチ')[0].medianRpe;
  assert.equal(one('8', 9), 8.5);
  assert.equal(one('', null, '7.5'), 7.5);
  assert.equal(one('', null, '11', 0, 'つらい'), null);
});

test('自重・13回以上だけの日は、推定1RM が null。自重は全部が本番のセット', () => {
  const days = exerciseDays([
    { date: at(2026, 11, 2), sets: [set('懸垂', 0, 8), set('懸垂', 0, 6)] },
    { date: at(2026, 11, 4), sets: [set('懸垂', 5, 15)] },
  ], '懸垂');
  assert.deepEqual(days.map(d => d.e1rm), [null, null]);
  assert.equal(days[0].topKg, 0);
  assert.equal(days[0].working.length, 2);
});

test('記録なし・使えない値のセット・読めない日付は、数えない', () => {
  assert.deepEqual(exerciseDays([], 'ベンチ'), []);
  assert.deepEqual(exerciseDays([{ date: at(2026, 11, 2), sets: [] }], 'ベンチ'), []);
  const days = exerciseDays([
    { date: 'いつか', sets: [set('ベンチ', 60, 8)] },
    { date: at(2026, 11, 2), sets: [set('ベンチ', NaN, 8), set('ベンチ', 60, 0), set('ベンチ', 60, NaN), set('ベンチ', -5, 8)] },
    { date: at(2026, 11, 3), sets: [set('ベンチ', NaN, 8), set('ベンチ', 60, 8)] },
  ], 'ベンチ');
  assert.equal(days.length, 1);
  assert.equal(days[0].topKg, 60);
});

test('中央値・いちばん多く使った重さ・いつもの回数', () => {
  assert.equal(median([]), null);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([10, 9, 100]), 10, '文字の順ではなく、数の順');
  assert.equal(mainWeight([set('a', 60, 8), set('a', 60, 8), set('a', 65, 3)]), 60);
  assert.equal(mainWeight([set('a', 65, 3), set('a', 60, 8)]), 65, '同じ数なら重いほう');
  assert.equal(mainWeight([set('a', 60, 8), set('a', 65, 3)]), 65);
  assert.equal(mainWeight([]), 0);
  const days = exerciseDays([12, 12, 12, 12, 12, 6, 6, 6, 6].map((reps, i) => ({ date: at(2026, 11, 1 + i), sets: [set('a', 50, reps), set('a', 20, 30)] })), 'a');
  assert.equal(usualReps(days), 6, '直近4回だけを見る。ウォームアップの30回は入れない');
  assert.equal(usualReps([]), null);
});

test('kg の表示: いらない 0 を付けない', () => {
  assert.deepEqual([65, 62.5, 1.25, 0, 57.50000000000001].map(kgText), ['65', '62.5', '1.25', '0', '57.5']);
});
