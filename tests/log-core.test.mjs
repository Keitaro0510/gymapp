// 記録の画面の計算（src/screens/log/log-core.ts）のテスト。画面の動きは tests/screens/log.spec.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bodyLevels, bodySide, countdownText, dayText, findExercises, firstEntry, gains, itemText, lastLine, minutesText, nextStep, pickRows, recordsOf, restLevel, restPhase,
  rpeText, setText, stepsOf, suggestNames, totals,
} from '../src/screens/log/log-core.ts';

const NOW = new Date(2026, 11, 31, 19, 30);
const at = (month, day, hour = 19) => new Date(2026, month - 1, day, hour).toISOString();
const set = (ex, kg, reps, more = {}) => ({ ex, kg, reps, rpe: null, note: '', ...more });
let n = 0;
const draftSet = (ex, kg, reps, more = {}) => ({ id: `s${++n}`, at: NOW.getTime() + n * 1000, ...set(ex, kg, reps), ...more });
const item = (ex, more = {}) => ({ ex, sets: 3, kg: 50, reps: 10, repsHi: 10, restSec: 150, reason: '前回 9・8・8回。あと1回ずつ', change: 'same', seconds: 600, ...more });
/** 新しい順（state.workouts と同じ） */
const workouts = [
  { date: at(12, 24), sets: [set('ラット', 20, 10), set('ラット', 47.5, 10), set('ラット', 47.5, 9), set('ラット', 50, 6), set('懸垂', 0, 8), set('懸垂', 0, 6)] },
  { date: at(12, 10), sets: [set('ラット', 45, 12), set('カール', 10, 12)] },
];

// ---------- 最初に出す値 ----------

test('最初の値: 入力中の前のセット → メニューの目安 → 前回の本番のセット → 0kg', () => {
  const plan = [item('ラット', { kg: 52.5, reps: 8 })];
  const sets = [draftSet('ラット', 40, 10), draftSet('ラット', 50, 7), draftSet('カール', 12, 9)];
  assert.deepEqual(firstEntry({ ex: 'ラット', sets, plan, workouts }), { kg: 50, reps: 7 }, '同じ種目の、最後のセット');
  assert.deepEqual(firstEntry({ ex: 'ラット', sets: [], plan, workouts }), { kg: 52.5, reps: 8 }, 'メニューから始めたら、その目安');
  assert.deepEqual(firstEntry({ ex: 'ラット', sets: [], plan: [], workouts }), { kg: 47.5, reps: 10 }, '前回いちばん多く使った重さと、その最初の回数（慣らしの20kgや、1回だけの50kgではない）');
  assert.deepEqual(firstEntry({ ex: '懸垂', sets: [], plan: [], workouts }), { kg: 0, reps: 8 }, '自重の種目');
  assert.deepEqual(firstEntry({ ex: 'はじめて', sets: [], plan: [], workouts }), { kg: 0, reps: 10 }, '記録がない種目');
  assert.deepEqual(firstEntry({ ex: 'はじめて', sets: [], plan: [], workouts: [] }), { kg: 0, reps: 10 });
});

// ---------- 前回の記録 ----------

test('前回の記録: 日付・何日前か・セット数・全部のセット。重さが違うときだけ、いちばん重いセットを目立たせる', () => {
  assert.deepEqual(lastLine(workouts, 'ラット', NOW), {
    when: '12/24（7日前）', count: 4,
    groups: [{ text: '20kg × 10', top: false }, { text: '47.5kg × 10・9', top: false }, { text: '50kg × 6', top: true }],
  });
  assert.deepEqual(lastLine(workouts, '懸垂', NOW).groups, [{ text: '自重 × 8・6', top: false }], '全部同じ重さなら、目立たせない');
  assert.equal(lastLine(workouts, 'カール', NOW).when, '12/10（21日前）');
  assert.equal(lastLine(workouts, 'はじめて', NOW), null);
  assert.equal(lastLine([{ date: at(12, 31, 8), sets: [set('ラット', 50, 5)] }, ...workouts], 'ラット', NOW).when, '12/31（今日）', '同じ日に2回');
});

test('文: 重さと回数・目安・日付・時間', () => {
  assert.equal(setText({ kg: 62.5, reps: 8 }), '62.5kg × 8');
  assert.equal(setText({ kg: 0, reps: 12 }), '自重 × 12');
  assert.equal(itemText(item('a')), '50kg × 10回');
  assert.equal(itemText(item('a', { kg: 0 })), '自重 × 10回');
  assert.equal(itemText(item('a', { kg: 0, change: 'first' })), 'はじめて・10回', '初めての種目の 0kg は、自重とは限らない');
  assert.equal(dayText(NOW), '12月31日 木曜');
  assert.deepEqual([null, 20, 45 * 60 + 29, 60 * 60, 72 * 60].map(minutesText), [null, '1分', '45分', '1時間', '1時間12分']);
});

test('きつさ: 数字の意味を、あと何回できたかで言う', () => {
  assert.deepEqual([10, 9.5, 9, 8.5, 8, 7.5, 7, 6.5, 6, 5, 1].map(rpeText), [
    'もう限界', 'あと1回できたかも', 'あと1回できた', 'あと1〜2回できた', 'あと2回できた', 'あと2〜3回できた', 'あと3回できた', 'あと3〜4回できた', 'あと4回できた', 'まだ余裕があった', 'まだ余裕があった']);
});

// ---------- メニュー ----------

test('メニューの進みと、次の種目。今の種目のあとから探し、なければ飛ばした種目にもどる', () => {
  const draft = { plan: [item('a'), item('b', { sets: 2 }), item('c')], sets: [draftSet('b', 10, 8), draftSet('x', 10, 8), draftSet('b', 10, 8)] };
  const steps = stepsOf(draft);
  assert.deepEqual(steps.map(s => [s.item.ex, s.done, s.full]), [['a', 0, false], ['b', 2, true], ['c', 0, false]]);
  assert.equal(nextStep(steps, 'a').item.ex, 'c', '終わった b は飛ばす');
  assert.equal(nextStep(steps, 'c').item.ex, 'a', '飛ばした種目');
  assert.equal(nextStep(steps, 'x').item.ex, 'a', 'メニューにない種目のあとは、残っている最初の種目');
  assert.equal(nextStep(steps, null).item.ex, 'a');
  assert.equal(nextStep([steps[1]], 'b'), null);
  assert.equal(nextStep([steps[0]], 'a'), null, '今の種目だけが残っているなら、次はない');
  assert.equal(nextStep([], 'a'), null);
});

// ---------- 自己ベスト ----------

test('自己ベスト: セットごとの更新。直せば、その分も変わる', () => {
  const a = draftSet('ラット', 50, 6), b = draftSet('ラット', 50, 8), c = draftSet('ラット', 52.5, 5), d = draftSet('はじめて', 100, 5);
  const records = recordsOf(workouts, [a, b, c, d]);
  assert.deepEqual([...records].map(([id, r]) => [id, r.text]), [[b.id, '最多回数 50kg×8回（+2回）'], [c.id, '最高重量 52.5kg（+2.5kg）']]);
  assert.deepEqual([...recordsOf(workouts, [a, { ...b, reps: 6 }]).keys()], []);
});

test('自己ベストのまとめ: 種目ごとに1つ。今日より前の記録と比べる', () => {
  const sets = [draftSet('ラット', 52.5, 5), draftSet('ラット', 55, 3), draftSet('懸垂', 0, 9), draftSet('懸垂', 0, 10), draftSet('カール', 10, 12), draftSet('はじめて', 80, 5)];
  assert.deepEqual(gains(workouts, sets).map(r => [r.ex, r.text]), [
    ['ラット', '最高重量 55kg（+5kg）'],
    ['懸垂', '最多回数 自重×10回（+2回）'],
  ]);
  assert.deepEqual(gains([], sets), []);
});

test('合計: セット・回数・重さ・種目（やった順）', () => {
  const sets = [draftSet('b', 50, 10), draftSet('a', 0, 12), draftSet('b', 52.5, 8)];
  const t = totals(sets);
  assert.deepEqual([t.sets, t.reps, t.volume], [3, 30, 920]);
  assert.deepEqual(t.exercises.map(e => [e.ex, e.sets.map(s => s.kg)]), [['b', [50, 52.5]], ['a', [0]]]);
  assert.deepEqual(totals([]), { sets: 0, reps: 0, volume: 0, exercises: [] });
  assert.equal(totals([draftSet('a', 0.1, 3), draftSet('a', 0.2, 1)]).volume, 0.5, '小数の誤差を出さない');
});

test('体の光り方: 今日の分だけ。自重の種目も光り、部位のない種目では落ちない', () => {
  const parts = new Map([['懸垂', { primary: 'lats', secondary: ['biceps'] }], ['なし', { primary: null, secondary: [] }]]);
  assert.deepEqual(bodyLevels(workouts, parts, [draftSet('懸垂', 0, 8), draftSet('なし', 20, 8), draftSet('知らない', 20, 8)], NOW), { lats: 1, biceps: 0.5 });
  assert.deepEqual(bodyLevels([], parts, [draftSet('なし', 20, 8)], NOW), {});
  assert.equal(bodySide({ lats: 1, biceps: 0.5 }), 'back');
  assert.equal(bodySide({ chest: 1, triceps: 0.5 }), 'front');
  assert.equal(bodySide({}), 'front');
});

// ---------- 休憩 ----------

test('休憩: 残りは時刻の差。100秒からは 分:秒', () => {
  const rest = { startedAt: 1000, endsAt: 91_000 };
  assert.deepEqual([restPhase(null, 0), restPhase(rest, 1000), restPhase(rest, 90_999), restPhase(rest, 91_000)], ['none', 'on', 'on', 'over']);
  assert.equal(restPhase(rest, 91_000 + 11 * 60e3), 'none', '終わってから長くたったら、もう知らせない');
  assert.deepEqual([90_000, 89_999, 89_001, 89_000, 1, 0, -5, 99_000, 99_001, 150_000].map(countdownText), ['90', '90', '90', '89', '1', '0', '0', '99', '1:40', '2:30']);
  assert.deepEqual([1000, 46_000, 91_000, 200_000, -5].map(t => restLevel(rest, t)), [1, 0.5, 0, 0, 1]);
  assert.equal(restLevel({ startedAt: 5, endsAt: 5 }, 5), 0, '長さのない休憩でも NaN にしない');
});

// ---------- 種目を選ぶ ----------

const info = (name, primary = null) => ({ id: `id-${name}`, name, primary, secondary: [], notes: '', videoUrl: null });
const infos = [info('ベンチプレス', 'chest'), info('カール', 'biceps'), info('ラット', 'lats'), info('ケトルベル'), info('懸垂', 'lats')];

test('種目の一覧: 今日やった種目 → 最近やった順 → まだの種目。前回の重さと回数が付く', () => {
  const rows = pickRows({ infos, workouts, sets: [draftSet('カール', 10, 9), draftSet('カール', 10, 8)] });
  assert.deepEqual(rows.map(r => [r.name, r.part, r.today]), [['カール', 'arms', 2], ['ラット', 'back', 0], ['懸垂', 'back', 0], ['ベンチプレス', 'chest', 0], ['ケトルベル', null, 0]]);
  assert.deepEqual(rows[1].last, { at: new Date(at(12, 24)), kg: 47.5, reps: 10, sets: 4 });
  assert.deepEqual([rows[2].last.kg, rows[3].last], [0, null]);
  assert.deepEqual(pickRows({ infos: [], workouts: [], sets: [] }), []);
});

test('検索: ひらがな・半角・空白で区切った言葉でも見つかる', () => {
  const rows = ['ベンチプレス', 'ダンベルベンチプレス', 'EZバーカール', 'ワンハンドダンベルロウ'].map(name => ({ name }));
  const find = q => findExercises(rows, q).map(r => r.name);
  assert.deepEqual(find(''), rows.map(r => r.name));
  assert.deepEqual(find('べんち'), ['ベンチプレス', 'ダンベルベンチプレス']);
  assert.deepEqual(find('ﾛｳ'), ['ワンハンドダンベルロウ']);
  assert.deepEqual(find('ez カール'), ['EZバーカール']);
  assert.deepEqual(find('だんべる　べんち'), ['ダンベルベンチプレス']);
  assert.deepEqual(find('ない'), []);
});

test('標準の種目から、まだない名前を出す（足すと部位が入る）', () => {
  assert.deepEqual(suggestNames('べんち', ['ベンチプレス']), ['ダンベルベンチプレス']);
  assert.equal(suggestNames('ベンチプレス', ['ベンチプレス']).includes('ベンチプレス'), false);
  assert.ok(suggestNames('', []).length > 30);
});
