// 種目の管理と、種目のページの計算（src/screens/exercise/ の .ts）のテスト。画面の動きは tests/screens/exercise.spec.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyChanges, checkChanges } from '../src/data.ts';
import { addExerciseChanges, deleteExerciseChanges, moveExerciseChanges, rowsToView } from '../src/gym-rows.ts';
import { DEFAULT_PARTS } from '../src/muscles.ts';
import { addManyChanges, candidates, matchesText, restoreChanges } from '../src/screens/exercise/add.ts';
import { notesChanges, videoChanges } from '../src/screens/exercise/detail.ts';
import { dropIndex, moved, reorderChanges } from '../src/screens/exercise/order.ts';
import { durationText, without } from '../src/screens/exercise/pace-core.ts';
import { bestOf, dateText, runsText } from '../src/screens/exercise/recent.ts';
import { partLevels, sameParts, sideOf, toggleSecondary, withPrimary } from '../src/screens/exercise/parts-edit.ts';

let n = 0;
const newId = () => `new-${++n}`;
const ex = (id, name, position, more = {}) => ({ id, name, position, deleted_at: null, ...more });
const rows = () => ({
  gym_exercises: [ex('a', 'ベンチプレス', 0), ex('b', 'スクワット', 1), ex('c', '懸垂', 2), ex('old', '昔の種目', 3, { deleted_at: '2026-10-01T00:00:00Z', primary_muscle: 'biceps', notes: 'メモ' }), ex('d', 'クランチ', 4)],
  gym_workouts: [], gym_sets: [],
});
const names = r => rowsToView(r).exercises;
const after = (r, changes) => applyChanges(r, changes, '2026-12-31T00:00:00Z');

// ---------- 並べ替え ----------

test('並べ替え: 並びが変わった行だけ、位置を 0 からの連番に付け直す。消した種目には触らない', () => {
  const ch = reorderChanges(rows(), ['d', 'a', 'b', 'c']);
  assert.deepEqual(ch.map(c => [c.id, c.row]), [['d', { position: 0 }], ['a', { position: 1 }], ['b', { position: 2 }], ['c', { position: 3 }]]);
  assert.equal(checkChanges(ch).length, 4);
  assert.deepEqual(names(after(rows(), ch)), ['クランチ', 'ベンチプレス', 'スクワット', '懸垂']);
  assert.deepEqual(reorderChanges(rows(), ['a', 'b', 'c', 'd']).map(c => c.id), ['d'], '間があいていた番号だけ詰める');
});

test('並べ替え: 1つ動かしたときは、今までの ↑↓ と同じ変更になる（番号の抜けや重なりがあっても）', () => {
  const messy = { gym_exercises: [ex('a', 'A', 5), ex('b', 'B', 5), ex('c', 'C', 9), ex('x', 'X', 7, { deleted_at: 'x' }), ex('d', 'D', 30)] };
  const ids = ['a', 'b', 'c', 'd'];
  for (const [i, dir] of [[0, 1], [1, -1], [2, 1], [3, -1]]) {
    assert.deepEqual(reorderChanges(messy, moved(ids, i, i + dir)), moveExerciseChanges(messy, 'ABCD'[i], dir), `${i} を ${dir}`);
  }
});

test('並べ替えている間に、別の端末で種目が増えた・消えたとき: 増えた分は後ろに残し、消えた分は無視する', () => {
  const r = after(rows(), [{ table: 'gym_exercises', action: 'insert', id: 'e', row: { name: '新しい種目', position: 5, deleted_at: null } }, ...deleteExerciseChanges(rows(), 'スクワット', '2026-12-31T00:00:00Z')]);
  const ch = reorderChanges(r, ['c', 'b', 'a', 'd']);
  assert.deepEqual(names(after(r, ch)), ['懸垂', 'ベンチプレス', 'クランチ', '新しい種目']);
  assert.ok(ch.every(c => c.id !== 'b'));
  assert.deepEqual(reorderChanges({}, ['a']), []);
});

test('並べ替え: 指で動かした量から、入る場所を決める（行の高さがちがっても）', () => {
  const slots = [{ top: 0, height: 60 }, { top: 60, height: 90 }, { top: 150, height: 60 }, { top: 210, height: 60 }];
  assert.equal(dropIndex(slots, 0, 0), 0);
  assert.equal(dropIndex(slots, 0, 70), 0, '次の行の真ん中を越えるまでは動かない');
  assert.equal(dropIndex(slots, 0, 80), 1);
  assert.equal(dropIndex(slots, 0, 9999), 3);
  assert.equal(dropIndex(slots, 3, -9999), 0);
  assert.equal(dropIndex(slots, 2, -61), 2);
  assert.equal(dropIndex(slots, 2, -80), 1);
  assert.deepEqual(moved(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moved(['a', 'b', 'c', 'd'], 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moved(['a', 'b'], 0, 5), ['b', 'a'], '端で止まる');
});

// ---------- 足す・消す・戻す ----------

test('いくつかまとめて足す: 標準の部位が入る。もうある種目は足さず、消した種目は戻す（部位もメモもそのまま）', () => {
  const ch = addManyChanges(rows(), ['ラットプルダウン', 'ベンチプレス', '昔の種目', 'わたしの種目', 'ラットプルダウン'], newId);
  assert.equal(checkChanges(ch).length, 3);
  const v = rowsToView(after(rows(), ch));
  assert.deepEqual(v.exercises, ['ベンチプレス', 'スクワット', '懸垂', 'クランチ', 'ラットプルダウン', '昔の種目', 'わたしの種目']);
  const info = name => v.exerciseInfos.find(e => e.name === name);
  assert.equal(info('ラットプルダウン').primary, 'lats');
  assert.deepEqual(info('ラットプルダウン').secondary, DEFAULT_PARTS['ラットプルダウン'].secondary);
  assert.deepEqual([info('昔の種目').id, info('昔の種目').primary, info('昔の種目').notes], ['old', 'biceps', 'メモ']);
  assert.equal(info('わたしの種目').primary, null);
  assert.deepEqual(addManyChanges(rows(), ['ベンチプレス'], newId), []);
});

test('1つだけ足すときは、今までの「追加」と同じ変更になる', () => {
  for (const name of ['ラットプルダウン', '昔の種目', 'わたしの種目']) {
    n = 0;
    const one = addExerciseChanges(rows(), name, newId);
    n = 0;
    assert.deepEqual(addManyChanges(rows(), [name], newId), one, name);
  }
});

test('消したのを元に戻す: 同じ行を、元の場所に戻す', () => {
  const gone = after(rows(), deleteExerciseChanges(rows(), 'スクワット', '2026-12-31T00:00:00Z'));
  assert.deepEqual(names(gone), ['ベンチプレス', '懸垂', 'クランチ']);
  const ch = restoreChanges(gone, 'b', ['a', 'b', 'c', 'd']);
  assert.equal(checkChanges(ch).length, ch.length);
  assert.deepEqual(names(after(gone, ch)), ['ベンチプレス', 'スクワット', '懸垂', 'クランチ']);
  assert.deepEqual(restoreChanges(rows(), 'b', ['a', 'b', 'c', 'd']), [], 'もう戻っている');
  assert.deepEqual(restoreChanges(rows(), 'ない', ['a']), []);
  const again = after(gone, addExerciseChanges(gone, 'わたしの種目', newId));
  assert.deepEqual(names(after(again, restoreChanges(again, 'b', ['a', 'b', 'c', 'd']))), ['ベンチプレス', 'スクワット', '懸垂', 'クランチ', 'わたしの種目'], 'そのあとに足した種目は後ろ');
});

test('足す候補: 前に使っていた種目が先。よくある種目は、まだ足していないものだけを部位ごとに', () => {
  const list = candidates(rows());
  assert.deepEqual(list[0], { label: '前に使っていた種目', names: ['昔の種目'] });
  assert.deepEqual(list.slice(1).map(g => g.label), ['胸', '背中', '脚', '肩', '腕', '腹']);
  const all = list.slice(1).flatMap(g => g.names);
  assert.ok(!all.includes('ベンチプレス') && !all.includes('懸垂') && !all.includes('クランチ'));
  assert.equal(all.length, Object.keys(DEFAULT_PARTS).length - 3);
  assert.equal(new Set(all).size, all.length);
  assert.ok(list[1].names.includes('ダンベルフライ'));
  const removed = after(rows(), deleteExerciseChanges(rows(), 'ベンチプレス', '2026-12-31T00:00:00Z'));
  assert.deepEqual(candidates(removed)[0].names, ['ベンチプレス', '昔の種目']);
  assert.ok(!candidates(removed).slice(1).some(g => g.names.includes('ベンチプレス')), '2か所には出さない');
  assert.equal(candidates({})[0].label, '胸', '消した種目がなければ、その見出しは出さない');
});

test('候補のしぼり込み: ひらがな・半角・大文字小文字のちがいは見ない', () => {
  assert.ok(matchesText('ベンチプレス', 'べんち'));
  assert.ok(matchesText('ベンチプレス', 'ﾌﾟﾚｽ'));
  assert.ok(matchesText('EZバーカール', 'ez'));
  assert.ok(matchesText('懸垂', ' 懸垂 '));
  assert.ok(matchesText('懸垂', ''));
  assert.ok(!matchesText('懸垂', 'ベンチ'));
});

// ---------- 部位 ----------

test('部位を選ぶ: 主と同じ部位は、補助から外す。もう一度押すと外れる', () => {
  const p = { primary: 'chest', secondary: ['delt_front', 'triceps'] };
  assert.deepEqual(withPrimary(p, 'triceps'), { primary: 'triceps', secondary: ['delt_front'] });
  assert.deepEqual(withPrimary(p, 'chest'), { primary: null, secondary: ['delt_front', 'triceps'] }, '選んである部位を押すと、未設定にもどる');
  assert.deepEqual(toggleSecondary(p, 'abs').secondary, ['delt_front', 'triceps', 'abs']);
  assert.deepEqual(toggleSecondary(p, 'triceps').secondary, ['delt_front']);
  assert.deepEqual(toggleSecondary(p, 'chest'), p, '主の部位は、補助に選べない');
  assert.ok(sameParts(p, { primary: 'chest', secondary: ['triceps', 'delt_front'] }));
  assert.ok(!sameParts(p, { primary: 'chest', secondary: ['triceps'] }) && !sameParts(p, { ...p, primary: null }));
});

test('体の光り方: 主は1、補助は0.5。向きは、主の部位がよく見えるほう', () => {
  assert.deepEqual(partLevels({ primary: 'chest', secondary: ['triceps'] }), { chest: 1, triceps: .5 });
  assert.deepEqual(partLevels({ primary: null, secondary: [] }), {});
  assert.equal(sideOf('chest'), 'front');
  assert.equal(sideOf('lats'), 'back');
  assert.equal(sideOf('triceps'), 'back');
  assert.equal(sideOf(null), 'front');
});

// ---------- 最近の記録・最高 ----------

const s = (kg, reps, name = 'ベンチプレス') => ({ ex: name, kg, reps, rpe: '8', note: '' });
const w = (date, ...sets) => ({ date: new Date(date).toISOString(), sets });

test('1日分のセットの書き方: 重さが変わるところで分ける。0kg は自重', () => {
  assert.equal(runsText([s(65, 8), s(65, 7), s(65, 6)]), '65kg × 8・7・6');
  assert.equal(runsText([s(40, 10), s(62.5, 8), s(62.5, 8), s(40, 12)]), '40kg × 10、62.5kg × 8・8、40kg × 12');
  assert.equal(runsText([s(0, 12), s(0, 10)]), '自重 × 12・10');
  assert.equal(dateText(new Date(2026, 11, 28)), '12/28（月）');
  assert.equal(dateText(new Date(2025, 11, 28), new Date(2026, 11, 31)), '2025/12/28（日）', '去年の記録は、年も出す');
  assert.equal(dateText(new Date(2026, 0, 5), new Date(2026, 11, 31)), '1/5（月）');
});

test('最高: 重さのある種目は最高重量とその回数、自重だけの種目は最多回数。記録がなければ null', () => {
  const log = [w('2026-12-28T19:00', s(65, 6), s(65, 8)), w('2026-12-20T19:00', s(65, 5)), w('2026-12-10T19:00', s(60, 10))];
  assert.deepEqual(bestOf(log, 'ベンチプレス'), { kg: 65, reps: 8, date: new Date(2026, 11, 28) }, 'いちばん重い重さで、いちばん多くできた回');
  assert.deepEqual(bestOf([...log, w('2026-12-15T19:00', s(65, 8))], 'ベンチプレス').date, new Date(2026, 11, 15), '同じなら、最初に届いた日');
  assert.equal(bestOf(log, 'スクワット'), null);
  const pull = [w('2026-12-28T19:00', s(0, 9, '懸垂')), w('2026-12-20T19:00', s(0, 12, '懸垂'), s(0, 8, '懸垂'))];
  assert.deepEqual(bestOf(pull, '懸垂'), { kg: 0, reps: 12, date: new Date(2026, 11, 20) });
  assert.deepEqual(bestOf([...pull, w('2026-12-29T19:00', s(5, 6, '懸垂'))], '懸垂'), { kg: 5, reps: 6, date: new Date(2026, 11, 29) });
  assert.equal(bestOf([w('2026-12-28T19:00', { ...s(65, 0) }), { date: 'x', sets: [s(70, 5)] }], 'ベンチプレス'), null, '使えない記録は数えない');
});

// ---------- メモ・動画のリンク ----------

test('メモと動画のリンクは、変えた列だけを送る。検査は今までと同じ（src/exercise-detail.ts）', () => {
  const r = { gym_exercises: [ex('a', 'ベンチプレス', 0, { notes: '胸を張る', video_url: 'https://youtu.be/abc' })] };
  assert.deepEqual(notesChanges(r, 'a', '足で押す'), [{ table: 'gym_exercises', action: 'update', id: 'a', row: { notes: '足で押す' } }]);
  assert.deepEqual(notesChanges(r, 'a', '胸を張る'), [], '同じなら送らない');
  assert.deepEqual(notesChanges(r, 'a', '')[0].row, { notes: '' }, '消せる');
  assert.throws(() => notesChanges(r, 'a', 'あ'.repeat(5001)), /長すぎ/);
  assert.throws(() => notesChanges(r, 'ない', 'x'), /見つかりません/);
  assert.deepEqual(videoChanges(r, 'a', ' youtu.be/xyz ')[0].row, { video_url: 'https://youtu.be/xyz' });
  assert.deepEqual(videoChanges(r, 'a', 'youtu.be/abc'), [], '整えて同じなら送らない');
  assert.deepEqual(videoChanges(r, 'a', '  ')[0].row, { video_url: null }, '空なら消す');
  assert.throws(() => videoChanges(r, 'a', 'javascript:alert(1)'), /動画のリンク/);
  const old = { gym_exercises: [ex('b', '列がない古い行', 0)] };
  assert.deepEqual([...notesChanges(old, 'b', ''), ...videoChanges(old, 'b', '')], []);
});

test('秒の書き方と、種目ごとの値を消した写し', () => {
  assert.deepEqual([45, 60, 90, 120, 150, 600].map(durationText), ['45秒', '1分', '1分30秒', '2分', '2分30秒', '10分']);
  const map = { a: 1, b: 2 };
  assert.deepEqual(without(map, 'a'), { b: 2 });
  assert.deepEqual([map, without(map, 'ない')], [{ a: 1, b: 2 }, { a: 1, b: 2 }]);
});
