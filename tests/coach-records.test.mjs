// 自己ベストの見分け（src/coach/records.ts）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newRecord } from '../src/coach/records.ts';

const set = (ex, kg, reps, rpe = null) => ({ ex, kg, reps, rpe, note: '' });
const day = (d, ...sets) => ({ date: new Date(2026, 10, d, 19).toISOString(), sets });
const prior = [ // 並びはばらばら
  day(10, set('ベンチ', 60, 8), set('ベンチ', 60, 7), set('スクワット', 120, 5)),
  day(17, set('ベンチ', 65, 5), set('ベンチ', 60, 9)),
  day(3, set('ベンチ', 57.5, 10), set('懸垂', 0, 8)),
];

test('最高の重さを超えたら weight', () => {
  assert.deepEqual(newRecord(prior, [], set('ベンチ', 67.5, 3)), {
    kind: 'weight', ex: 'ベンチ', value: 67.5, previous: 65, text: '最高重量 67.5kg（+2.5kg）',
  });
  assert.equal(newRecord(prior, [], set('ベンチ', 65, 5)), null, '同じ重さ・同じ回数は、更新ではない');
});

test('同じ重さ（かそれ以上）での最多回数を超えたら reps', () => {
  assert.deepEqual(newRecord(prior, [], set('ベンチ', 65, 6)), {
    kind: 'reps', ex: 'ベンチ', value: 6, previous: 5, text: '最多回数 65kg×6回（+1回）',
  });
  assert.equal(newRecord(prior, [], set('ベンチ', 60, 10)).previous, 9);
  assert.equal(newRecord(prior, [], set('ベンチ', 60, 9)), null);
  assert.equal(newRecord(prior, [], set('ベンチ', 55, 10)), null, '57.5kg で 10回できているので、55kg の 10回は更新ではない');
  assert.equal(newRecord(prior, [], set('ベンチ', 55, 11)).text, '最多回数 55kg×11回（+1回）');
});

test('回数の更新は、それまでの最高の重さの80%以上のセットだけ（アップの軽いセットでは知らせない）', () => {
  const before = [day(1, set('ベンチ', 60, 10))];
  assert.equal(newRecord(before, [], set('ベンチ', 20, 15)), null);
  assert.equal(newRecord(before, [], set('ベンチ', 47.5, 15)), null);
  assert.equal(newRecord(before, [], set('ベンチ', 48, 11)).text, '最多回数 48kg×11回（+1回）', 'ちょうど80%は入る');
  assert.equal(newRecord(before, [set('ベンチ', 80, 3)], set('ベンチ', 60, 12)), null, '今日の前のセットで最高が上がっていれば、それで見る');
  assert.equal(newRecord([day(1, set('懸垂', 0, 8))], [], set('懸垂', 0, 9)).kind, 'reps', '自重だけの種目は、いつも見る');
});

test('自重の種目は、重りを付けた回があっても、自重どうし・同じ重りどうしで回数を比べる', () => {
  const before = [day(1, set('懸垂', 0, 10)), day(2, set('懸垂', 5, 12), set('懸垂', 10, 3))];
  const text = (kg, reps, earlier = []) => newRecord(before, earlier, set('懸垂', kg, reps))?.text ?? null;
  assert.equal(text(0, 11), '最多回数 自重×11回（+1回）', '5kg×12回とは比べない');
  assert.equal(text(0, 10), null);
  assert.equal(text(5, 13), '最多回数 5kg×13回（+1回）', '最高の 10kg の80%未満でも見る');
  assert.equal(text(2.5, 20), null, '初めての重りは、比べる相手がないので、基準にする');
  assert.equal(text(0, 11, [set('懸垂', 0, 11)]), null, '今日の前のセットも入れる');
  assert.equal(text(12.5, 1), '最高重量 12.5kg（+2.5kg）');
  const bench = [day(1, set('ベンチプレス', 0, 10), set('ベンチプレス', 60, 10))];
  assert.equal(newRecord(bench, [], set('ベンチプレス', 0, 20)), null, '自重の種目でなければ、80%の決まりのまま');
});

test('重さと回数の両方なら、重さの1つだけ', () => {
  assert.equal(newRecord(prior, [], set('ベンチ', 70, 12)).kind, 'weight');
});

test('自重は回数で比べる。初めて重りを付けたら weight', () => {
  assert.deepEqual(newRecord(prior, [], set('懸垂', 0, 10)), {
    kind: 'reps', ex: '懸垂', value: 10, previous: 8, text: '最多回数 自重×10回（+2回）',
  });
  assert.equal(newRecord(prior, [], set('懸垂', 0, 8)), null);
  assert.equal(newRecord(prior, [], set('懸垂', 5, 3)).text, '最高重量 5kg（+5kg）');
});

test('初めての種目は、その日のうちは知らせない（最初の日が基準になる）', () => {
  assert.equal(newRecord([], [], set('ベンチ', 60, 8)), null);
  assert.equal(newRecord(prior, [], set('チェストプレス', 40, 10)), null);
  assert.equal(newRecord(prior, [set('チェストプレス', 40, 10)], set('チェストプレス', 45, 10)), null, '軽いほうから試している途中');
});

test('今日の前のセットも「前」に入れる（同じ更新を2回知らせない）', () => {
  const first = set('ベンチ', 67.5, 3);
  assert.equal(newRecord(prior, [first], set('ベンチ', 67.5, 3)), null);
  assert.equal(newRecord(prior, [first], set('ベンチ', 67.5, 4)).kind, 'reps');
  assert.equal(newRecord(prior, [set('スクワット', 200, 10)], set('ベンチ', 67.5, 3)).previous, 65, 'ほかの種目のセットとは比べない');
});

test('推定1RM が上がったときも、書くのは実際に上がった重さと回数だけ（Issue #6）', () => {
  const hit = newRecord([day(1, set('ベンチ', 60, 8))], [], set('ベンチ', 57.5, 12)); // 推定1RM は 76 → 80.5
  assert.equal(hit.kind, 'reps');
  assert.equal(hit.text, '最多回数 57.5kg×12回（+4回）');
});

test('使えない値でも落ちない。小数の重さの差に、端数を出さない', () => {
  assert.equal(newRecord(prior, [], set('ベンチ', NaN, 8)), null);
  assert.equal(newRecord(prior, [], set('ベンチ', 60, 0)), null);
  const odd = [day(1, set('ベンチ', NaN, 8), set('ベンチ', 60.1, 8, ''))];
  assert.equal(newRecord(odd, [], set('ベンチ', 60.3, 8, '8')).text, '最高重量 60.3kg（+0.2kg）');
  assert.equal(newRecord([day(1, set('ベンチ', NaN, 8))], [], set('ベンチ', 60, 8)), null, '使える記録がなければ、初めてと同じ');
});
