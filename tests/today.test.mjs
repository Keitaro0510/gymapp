// 今日の画面に出すものを決める計算（src/screens/today/view.ts）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { muscleRecovery } from '../src/coach/recovery.ts';
import { bodyLoad, facing, firstRange, goalLine, loadLabels, phrases, recoveryLabels, recoveryRows, remember, reviewWeek, timeWord, trimNextWeek, weekDots, yearToRecap } from '../src/screens/today/view.ts';

const P = (primary, ...secondary) => ({ primary, secondary });
const PARTS = new Map(Object.entries({
  ベンチプレス: P('chest', 'delt_front', 'triceps'), ラットプルダウン: P('lats', 'biceps'), 懸垂: P('lats', 'biceps'), クランチ: P('abs'), なぞの種目: P(null),
}));
const NOW = new Date(2026, 10, 12, 19, 30); // 木曜
const set = (ex, kg, reps) => ({ ex, kg, reps, rpe: null, note: '' });
const day = (d, ...sets) => ({ date: new Date(2026, 10, d, 19).toISOString(), sets });
const load = (workouts, range, now = NOW) => bodyLoad(workouts, PARTS, range, now);

test('今週は月曜から。いちばん多い部位が100%で、補助は半分', () => {
  const l = load([day(12, set('ベンチプレス', 50, 10)), day(9, set('ラットプルダウン', 40, 5)), day(8, set('クランチ', 0, 20))], 'week');
  assert.deepEqual(l.rows.map(r => [r.muscle, r.percent, r.sets]), [['chest', 100, 1], ['delt_front', 50, .5], ['triceps', 50, .5], ['lats', 40, 1], ['biceps', 20, .5]]);
  assert.equal(l.levels.chest, 1);
  assert.equal(l.hasWorkout, true);
  assert.deepEqual(load([day(12, set('ベンチプレス', 50, 10)), day(11, set('ラットプルダウン', 40, 5))], 'day').rows.map(r => r.muscle), ['chest', 'delt_front', 'triceps']);
});

test('自重だけの部位も光る。割合の代わりに、セット数を出す', () => {
  const l = load([day(12, set('ベンチプレス', 50, 10), set('クランチ', 0, 20), set('クランチ', 0, 20))], 'day');
  assert.ok(l.levels.abs > 0);
  assert.deepEqual(l.rows.at(-1), { muscle: 'abs', level: l.levels.abs, percent: null, sets: 2 });
  assert.deepEqual(loadLabels(l).find(x => x.muscle === 'abs'), { muscle: 'abs', title: '腹', value: '2', unit: 'セット' });
  // 懸垂だけの日（重さの合計が 0）でも、割り算で NaN にならない
  const only = load([day(12, set('懸垂', 0, 8))], 'day');
  assert.deepEqual(loadLabels(only), [{ muscle: 'lats', title: '広背筋', value: '1', unit: 'セット' }, { muscle: 'biceps', title: '上腕二頭筋', value: '0.5', unit: 'セット' }]);
});

test('記録がない・部位が未設定・回数0でも、空のまま落ちない', () => {
  assert.deepEqual(load([], 'day'), { levels: {}, rows: [], hasWorkout: false, unset: [] });
  const l = load([day(12, set('なぞの種目', 20, 10), set('ベンチプレス', 40, 0))], 'day');
  assert.deepEqual(l.rows, []);
  assert.deepEqual(l.unset, ['なぞの種目']);
  assert.equal(l.hasWorkout, true);
});

test('最初に開く範囲: 覚えた範囲に記録がなければ、何か灯る範囲にする', () => {
  const at = (saved, day, week, any = true) => firstRange(saved, { day, week, any });
  assert.equal(at(null, true, true), 'day');
  assert.equal(at(null, false, true), 'week');
  assert.equal(at('day', false, true), 'week');
  assert.equal(at('week', true, true), 'week');
  assert.equal(at('week', false, false), 'recovery');
  assert.equal(at('week', false, false, false), 'week'); // 記録が1件もない
  assert.equal(at(null, false, false, false), 'day');
});

test('引き出し線は、濃い部位から。名前は短く', () => {
  const l = load([day(12, set('ベンチプレス', 50, 10), set('ラットプルダウン', 70, 10))], 'day');
  assert.deepEqual(loadLabels(l).slice(0, 3), [
    { muscle: 'lats', title: '広背筋', value: '100', unit: '%' }, { muscle: 'chest', title: '胸', value: '71', unit: '%' }, { muscle: 'biceps', title: '上腕二頭筋', value: '50', unit: '%' }]);
  assert.equal(facing(loadLabels(l)), 'back');
  assert.equal(facing(loadLabels(l).slice(1)), 'front');
  assert.equal(facing([]), 'front');
});

test('回復: 回復中の部位は残りの時間、そのほかは長くあいた部位から', () => {
  const rec = muscleRecovery([day(12, set('ラットプルダウン', 40, 10)), day(6, set('ベンチプレス', 50, 10)), day(3, set('クランチ', 0, 20))], PARTS, NOW);
  assert.deepEqual(recoveryLabels(recoveryRows(rec, NOW)), [
    { muscle: 'lats', title: '広背筋 あと', value: '48', unit: '時間' }, { muscle: 'biceps', title: '上腕二頭筋 あと', value: '24', unit: '時間' },
    { muscle: 'abs', title: '腹', value: '9', unit: '日前' }, { muscle: 'chest', title: '胸', value: '6', unit: '日前' },
    { muscle: 'delt_front', title: '肩の前', value: '6', unit: '日前' }, { muscle: 'triceps', title: '上腕三頭筋', value: '6', unit: '日前' }]);
  assert.equal(recoveryRows(rec, NOW).length, 14); // 記録のない部位も、一覧には出す
  assert.deepEqual(recoveryLabels(recoveryRows(muscleRecovery([], PARTS, NOW), NOW)), []);
});

test('週の丸: 月曜から7日。やった日は、少なくても見える高さの水', () => {
  const dots = weekDots([day(12, set('クランチ', 0, 0)), day(10, set('ベンチプレス', 50, 10), set('ベンチプレス', 50, 10)), day(10, set('ベンチプレス', 50, 5)), day(8, set('ベンチプレス', 50, 10))], NOW);
  assert.equal(dots.map(d => d.label).join(''), '月火水木金土日');
  assert.deepEqual(dots.map(d => d.done), [false, true, false, true, false, false, false]);
  assert.deepEqual(dots.map(d => [d.today, d.future]).slice(2, 5), [[false, false], [true, false], [false, true]]);
  for (const d of dots) assert.ok(d.done ? d.level >= .3 && d.level <= 1 : d.level === 0);
  assert.ok(weekDots([], NOW).every(d => !d.done && d.level === 0));
});

test('週の目標の一行。届かない日数は言わない', () => {
  assert.equal(goalLine({ days: 0, goal: 3, left: 4 }), '目標は週3日です');
  assert.equal(goalLine({ days: 2, goal: 3, left: 4 }), 'あと1日で、目標の3日です');
  assert.equal(goalLine({ days: 1, goal: 4, left: 1 }), '目標は週4日です');
  assert.equal(goalLine({ days: 3, goal: 3, left: 0 }), '目標の3日に届いています');
  assert.equal(goalLine({ days: 5, goal: 3, left: 0 }), '目標の3日より、2日多めです');
});

test('講評の週: 日曜の21時からはその週、それまでは前の週', () => {
  const at = (...a) => { const w = reviewWeek(new Date(2026, 10, ...a)); return [w.start.getMonth() + 1, w.start.getDate(), w.reading]; };
  assert.deepEqual(at(12, 19, 30), [11, 2, 'later']);
  assert.deepEqual(at(15, 20, 59), [11, 2, 'later']);
  assert.deepEqual(at(15, 21, 0), [11, 9, 'now']);
  assert.deepEqual(at(16, 0, 0), [11, 9, 'later']);
});

test('新しい週が始まっていたら、「今週は○○から」のすすめは外す', () => {
  assert.equal(trimNextWeek('先週は2日・24セットでした。胸が9日あいているので、今週は胸から始めるのがおすすめです。'), '先週は2日・24セットでした。');
  assert.equal(trimNextWeek('ひとことだけ。'), 'ひとことだけ。');
});

test('年のふり返りの入口は、年末年始に、その年の記録があるときだけ', () => {
  const w = [{ date: new Date(2026, 5, 1).toISOString(), sets: [set('ベンチプレス', 50, 10)] }];
  assert.deepEqual(yearToRecap(w, new Date(2026, 11, 26)), { year: 2026, start: '2026-01-01' });
  assert.deepEqual(yearToRecap(w, new Date(2027, 0, 7, 23)), { year: 2026, start: '2026-01-01' });
  assert.equal(yearToRecap(w, new Date(2026, 11, 25)), null);
  assert.equal(yearToRecap(w, new Date(2027, 0, 8)), null);
  assert.equal(yearToRecap(w, new Date(2027, 11, 28)), null);
  assert.equal(yearToRecap([{ ...w[0], sets: [] }], new Date(2026, 11, 28)), null);
});

test('見出しは、言葉の切れ目で折れる', () => {
  assert.deepEqual(phrases('今日は背中がおすすめ'), ['今日は', '背中がおすすめ']);
  assert.deepEqual(phrases('今日は休むか、軽めに'), ['今日は', '休むか、', '軽めに']);
  assert.deepEqual(phrases('おつかれさまでした'), ['おつかれさまでした']);
});

test('目安の時刻を、普段の言葉で', () => {
  const h = n => new Date(NOW.getTime() + n * 3600e3);
  assert.equal(timeWord(h(2), NOW), '今日の夜');
  assert.equal(timeWord(h(6), NOW), '明日の夜中');
  assert.equal(timeWord(h(12), NOW), '明日の朝');
  assert.equal(timeWord(h(40), NOW), 'あさっての昼');
  assert.equal(timeWord(h(70), NOW), '日曜の夕方');
});

test('同じ引数なら、前の結果を返す（日付は、同じ時刻なら同じとみなす）', () => {
  let count = 0;
  const f = remember((list, date) => { count++; return list.length + date.getDate(); });
  const list = [1, 2];
  assert.equal(f(list, new Date(2026, 10, 12)), 14);
  assert.equal(f(list, new Date(2026, 10, 12)), 14);
  assert.equal(count, 1);
  assert.equal(f([1], new Date(2026, 10, 12)), 13);
  assert.equal(f(list, new Date(2026, 10, 12)), 14);
  assert.equal(count, 2);
});
