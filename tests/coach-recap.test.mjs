// 月・年のふり返りと、早送り（src/coach/recap.ts）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareOf } from '../src/screens/analysis/data.ts';
import { loadTimeline, recap } from '../src/coach/recap.ts';
import { summarizeRange } from '../src/stats.ts';
import { NOW, ODD_PARTS, PARTS, badValue, oddLog, sampleLog, set, shuffled, times } from './sample-log.mjs';

const on = (y, m, d, sets, { hour = 19, durationSec } = {}) => ({ date: new Date(y, m - 1, d, hour).toISOString(), sets, ...(durationSec === undefined ? {} : { durationSec }) });
const date = (y, m, d) => new Date(y, m - 1, d);
const month = (workouts, m, now = NOW, y = 2026) => recap(workouts, PARTS, 'month', date(y, m, 1), now);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≒ ${b}`);

test('1か月の数: 日数・回数・セット・回・重さ・時間。範囲は、その月の初めから次の月の前まで', () => {
  const log = [
    on(2026, 11, 30, times(9, 'ベンチプレス', 50)), on(2026, 12, 1, times(2, 'ベンチプレス', 50), { hour: 0, durationSec: 1800 }),
    on(2026, 11, 1, times(1, 'ベンチプレス', 50)), on(2026, 11, 3, times(3, 'ベンチプレス', 50), { hour: 7, durationSec: 1200 }), on(2026, 11, 3, times(2, 'クランチ', 0, 20), { durationSec: null }),
  ];
  const r = month(log, 11);
  assert.deepEqual([r.kind, r.start.getTime(), r.end.getTime()], ['month', date(2026, 11, 1).getTime(), date(2026, 12, 1).getTime()]);
  assert.deepEqual([r.days, r.sessions, r.sets, r.reps, r.volume, r.durationSec], [3, 4, 15, 170, 6500, 1200], '同じ日の2回は、1日・2回');
  assert.equal(month([on(2026, 11, 3, times(1, 'ベンチプレス'))], 11).durationSec, null, '所要時間のある記録がない');
});

test('途中の月・年は、今日まで。始まりが月の途中の日付でも、その月とみなす', () => {
  const r = recap([on(2026, 12, 5, times(1, 'ベンチプレス')), on(2026, 12, 31, times(5, 'ベンチプレス'))], PARTS, 'month', date(2026, 12, 9), NOW);
  assert.deepEqual([r.start.getTime(), r.end.getTime(), r.sets], [date(2026, 12, 1).getTime(), date(2026, 12, 31).getTime(), 1], '明日の記録は数えない');
  const y = recap([], PARTS, 'year', date(2026, 7, 1), NOW);
  assert.deepEqual([y.start.getTime(), y.end.getTime()], [date(2026, 1, 1).getTime(), date(2026, 12, 31).getTime()]);
  const past = recap([], PARTS, 'year', date(2025, 1, 1), NOW);
  assert.equal(past.end.getTime(), date(2026, 1, 1).getTime());
});

test('前の期間との比べ: 途中の期間は、前も同じ日数まで。前の期間に記録がなければ null', () => {
  const log = [on(2026, 12, 2, times(4, 'ベンチプレス', 50)), on(2026, 11, 4, times(2, 'ベンチプレス', 50)), on(2026, 11, 20, times(6, 'ベンチプレス', 50))];
  const early = month(log, 12, new Date(2026, 11, 10, 12));
  assert.deepEqual(early.prev, { days: 1, volume: 1000 }, '12/10 なら、11/10 まで');
  assert.deepEqual(month(log, 12, new Date(2027, 0, 5)).prev, { days: 2, volume: 4000 }, '終わった月は、前の月の全部');
  assert.deepEqual(month(log, 12, new Date(2026, 11, 2, 23)).prev, { days: 0, volume: 0 }, '前の月に記録はあるが、同じ日数まででは0');
  assert.equal(month(log, 11).prev, null);
  assert.deepEqual(recap(log, PARTS, 'year', date(2027, 1, 1), new Date(2027, 11, 31)).prev, { days: 3, volume: 6000 });
});

test('記録の更新: 期間の前の最高を超えたもの。前がなければ、期間の最初の日の最高から。上がり幅の大きい順に5つ', () => {
  const log = [
    on(2026, 10, 5, [set('ベンチプレス', 60, 8), set('懸垂', 0, 8)]),
    on(2026, 11, 2, [set('ベンチプレス', 62.5, 6), set('レッグプレス', 100, 10), set('レッグプレス', 110, 8)]),
    on(2026, 11, 9, [set('ベンチプレス', 65, 5), set('レッグプレス', 120, 8), set('懸垂', 0, 12)]),
    on(2026, 11, 16, [set('ベンチプレス', 65, 6), set('レッグカール', 30, 10)]),
  ];
  assert.deepEqual(month(log, 11).records, [
    { name: 'レッグプレス', from: 110, to: 120, gain: 10, date: new Date(log[2].date) },
    { name: 'ベンチプレス', from: 60, to: 65, gain: 5, date: new Date(log[2].date) },
  ], '日付は、その重さに初めて届いた日。自重と、1日だけの種目は入らない');
  assert.deepEqual(month([log[0], on(2026, 11, 3, [set('ベンチプレス', 57.5, 8)])], 11).records, [], '前の最高に届いていない');
  const many = Array.from({ length: 7 }, (_, i) => [on(2026, 10, 5, [set(`種目${i}`, 20, 10)]), on(2026, 11, 5, [set(`種目${i}`, 20.1 + i, 10)])]).flat();
  assert.deepEqual(month(many, 11).records.map(r => [r.name, r.gain]), [['種目6', 6.1], ['種目5', 5.1], ['種目4', 4.1], ['種目3', 3.1], ['種目2', 2.1]]);
});

test('よくやった種目（セットの多い順に5つ）と、鍛えた部位の割合（合計1。分析の画面と同じ数え方）', () => {
  const log = [on(2026, 11, 2, [...times(4, 'ベンチプレス', 60, 10), ...times(4, 'クランチ', 0, 20), ...times(1, 'レッグカール', 30, 10)])];
  const r = month(log, 11);
  assert.deepEqual(r.topExercises, [{ name: 'ベンチプレス', sets: 4, volume: 2400 }, { name: 'クランチ', sets: 4, volume: 0 }, { name: 'レッグカール', sets: 1, volume: 300 }]);
  near(r.muscles.reduce((a, m) => a + m.share, 0), 1);
  // 胸2400・肩1200・三頭1200・ハム300・ふくらはぎ150。自重のクランチは、割合には入れず、体の光にだけ入れる
  assert.deepEqual(r.muscles.map(m => m.muscle), ['chest', 'delt_front', 'triceps', 'hamstrings', 'calves']);
  near(r.muscles[0].share, 2400 / 5250);
  const analysis = shareOf(log, PARTS, 'month', new Date(2026, 10, 30, 12)).muscles;
  for (const m of r.muscles) near(m.share, analysis.get(m.muscle));
  near(r.levels.abs, 1); // ふだんの1セット（600）×4 = 胸と同じ
  near(r.levels.chest, 1);
  near(r.levels.hamstrings, 300 / 2400);
  // 自重だけの月は、仮の重さで割合を出す
  const body = month([on(2026, 11, 2, times(4, 'クランチ', 0, 20))], 11);
  near(body.muscles.reduce((a, m) => a + m.share, 0), 1);
  assert.equal(body.muscles[0].muscle, 'abs');
});

test('いちばん多い曜日と、続いた週（1回以上やった週。月曜から）', () => {
  // 月曜 11/2・11/9・11/23、金曜 11/6・11/13。11/16 の週は休み
  const log = [on(2026, 11, 2, times(1, 'ベンチプレス')), on(2026, 11, 6, times(1, 'ベンチプレス')), on(2026, 11, 9, times(1, 'ベンチプレス')), on(2026, 11, 13, times(1, 'ベンチプレス')), on(2026, 11, 23, times(1, 'ベンチプレス'))];
  assert.deepEqual([month(log, 11).busiestWeekday, month(log, 11).streakWeeks], [1, 2]);
  const sunday = [on(2026, 11, 8, times(1, 'ベンチプレス')), on(2026, 11, 9, times(1, 'ベンチプレス'))];
  assert.deepEqual([month(sunday, 11).busiestWeekday, month(sunday, 11).streakWeeks], [1, 2], '同じ数なら、月曜から数えて先の曜日。日曜と次の日の月曜は、別の週');
  // 年をまたぐ週は、その年の中の分だけ
  const dec = [on(2026, 12, 28, times(1, 'ベンチプレス')), on(2027, 1, 1, times(1, 'ベンチプレス'))];
  assert.equal(recap(dec, PARTS, 'year', date(2027, 1, 1), new Date(2027, 1, 1)).streakWeeks, 1);
});

test('記録のない期間・先の期間は、全部 0 か null', () => {
  for (const r of [month([], 11), month(sampleLog(), 3), recap(sampleLog(), PARTS, 'month', date(2027, 2, 1), NOW)]) {
    assert.deepEqual([r.days, r.sessions, r.sets, r.reps, r.volume, r.durationSec, r.busiestWeekday, r.streakWeeks], [0, 0, 0, 0, 0, null, null, 0]);
    assert.deepEqual([r.topExercises, r.records, r.muscles], [[], [], []]);
    assert.ok(r.end >= r.start);
  }
});

test('架空の1年: カレンダーの月の合計と同じ数。順番が変わっても同じ。変わったデータでも落ちない', () => {
  const log = sampleLog(), r = recap(log, PARTS, 'year', date(2026, 1, 1), NOW);
  const s = summarizeRange(log, date(2026, 1, 1), date(2027, 1, 1));
  assert.deepEqual([r.days, r.sets, r.reps, r.volume], [s.days, s.totalSets, s.totalReps, s.totalWeight]);
  assert.equal(r.days, 45);
  assert.equal(r.records.length, 5);
  assert.deepEqual(recap(shuffled(log), PARTS, 'year', date(2026, 1, 1), NOW), r);
  for (const kind of ['month', 'year']) for (const m of [8, 9, 11, 12]) assert.equal(badValue(recap(oddLog(), ODD_PARTS, kind, date(2026, m, 1), NOW)), null);
});

test('早送り: 1週ごと。日数と重さは積み上げ、体の濃さはその週の分', () => {
  // 11/2 は月曜
  const log = [on(2026, 11, 4, times(4, 'ベンチプレス', 50)), on(2026, 11, 10, times(2, 'ベンチプレス', 50)), on(2026, 11, 11, times(2, 'レッグカール', 50)), on(2026, 11, 24, times(4, 'クランチ', 0, 20))];
  const f = loadTimeline(log, PARTS, date(2026, 11, 4), date(2026, 11, 27));
  assert.deepEqual(f.map(x => `${x.date.getMonth() + 1}/${x.date.getDate()}`), ['11/8', '11/15', '11/22', '11/26'], 'その週の最後の日。終わりは end の前の日');
  assert.deepEqual(f.map(x => [x.days, x.volume]), [[1, 2000], [3, 4000], [3, 4000], [4, 4000]]);
  assert.deepEqual(f[0].levels, { chest: 1, delt_front: 0.5, triceps: 0.5 });
  assert.deepEqual(f[1].levels, { chest: 0.5, delt_front: 0.25, triceps: 0.25, hamstrings: 0.5, calves: 0.25 }, 'よくやった週より少なければ、薄い');
  assert.deepEqual(f[2].levels, {}, '休んだ週は、光らない');
  assert.deepEqual(f[3].levels, { abs: 1 }, '自重だけの週も光る');
});

test('早送り: 架空の記録の全期間。最後の数は、ふり返りと同じ', () => {
  const log = sampleLog(), first = new Date(log.at(-1).date);
  const f = loadTimeline(log, PARTS, first, NOW);
  const r = recap(log, PARTS, 'year', date(2026, 1, 1), NOW);
  assert.deepEqual([f.at(-1).days, f.at(-1).volume], [r.days, r.volume], '始まりの日の記録も、時刻によらず入る');
  assert.equal(f.at(-1).date.getDate(), 30, '終わりが時刻つきなら、その日まで');
  assert.ok(f.length >= 16 && f.length <= 20, String(f.length));
  for (const x of f) for (const v of Object.values(x.levels)) assert.ok(v > 0 && v <= 1);
  assert.ok(f.every((x, i) => !i || (x.date > f[i - 1].date && x.days >= f[i - 1].days && x.volume >= f[i - 1].volume)));
  assert.deepEqual(loadTimeline(shuffled(log), PARTS, first, NOW), f);
  assert.equal(badValue(loadTimeline(oddLog(), ODD_PARTS, date(2026, 8, 1), NOW)), null);
  for (const [s, e] of [[NOW, first], [new Date(NaN), NOW], [first, new Date(NaN)]]) assert.deepEqual(loadTimeline(log, PARTS, s, e), []);
  assert.deepEqual(loadTimeline([], PARTS, date(2026, 12, 21), NOW).map(x => [x.days, x.volume, x.levels]), [[0, 0, {}], [0, 0, {}]]);
});
