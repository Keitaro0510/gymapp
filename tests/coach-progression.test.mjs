// 次の重さと回数（src/coach/progression.ts）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextTarget } from '../src/coach/progression.ts';

const NOW = new Date(2026, 11, 28, 12);
const CHEST = { primary: 'chest', secondary: ['delt_front', 'triceps'] };
const set = (ex, kg, reps, rpe = null) => ({ ex, kg, reps, rpe, note: '' });
/** ago 日前の記録。sets は [重さ, 回数, RPE?] */
const day = (ex, ago, ...sets) => ({ date: new Date(2026, 11, 28 - ago, 9).toISOString(), sets: sets.map(([kg, reps, rpe]) => set(ex, kg, reps, rpe)) });
/** 古い順に [何日前, ...セット] を並べる。返すのは新しい順 */
const log = (ex, ...days) => days.map(([ago, ...sets]) => day(ex, ago, ...sets)).reverse();
const same = (n, kg, reps, rpe) => Array.from({ length: n }, () => [kg, reps, rpe]);

const BENCH = 'ベンチプレス'; // バーベル（刻み 2.5）・大きい種目（6〜10回）
const bench = (...days) => nextTarget(log(BENCH, ...days), BENCH, CHEST, 'muscle', NOW);
const pick = t => [t.kg, t.reps, t.repsHi, t.sets, t.change];

test('記録がなければ null', () => {
  assert.equal(nextTarget([], BENCH, CHEST, 'muscle', NOW), null);
  assert.equal(nextTarget(log('スクワット', [3, [100, 5]]), BENCH, CHEST, 'muscle', NOW), null);
});

test('全セットが上限まで → 1刻み重く、下限の回数から', () => {
  const t = bench([3, ...same(3, 47.5, 10)]);
  assert.deepEqual(pick(t), [50, 6, 10, 3, 'up']);
  assert.equal(t.reason, '前回 47.5kg を全部10回できたので +2.5kg');
  const one = bench([3, [40, 8], [47.5, 10]]);
  assert.equal(one.reason, '前回 47.5kg を10回できたので +2.5kg', '1セットだけなら「全部」と書かない');
});

test('全セットが下限以上 → 同じ重さで、いちばん少なかった回数+1（上限まで）', () => {
  const t = bench([3, [60, 10], [60, 9], [60, 8]]);
  assert.deepEqual(pick(t), [60, 9, 10, 3, 'same']);
  assert.equal(t.reason, '前回 10・9・8回。少ないセットをあと1回');
  assert.equal(bench([3, [60, 10], [60, 10], [60, 9]]).reps, 10);
});

test('下限に届かない: 1日目は同じ重さ、2日続けば5%、3日以上で10%軽く', () => {
  const miss = ago => [ago, [60, 7], [60, 5]];
  const one = bench([10, ...same(2, 60, 7)], miss(3));
  assert.deepEqual(pick(one), [60, 6, 10, 2, 'same']);
  const two = bench([17, ...same(2, 60, 7)], miss(10), miss(3));
  assert.deepEqual(pick(two), [55, 7, 10, 2, 'down'], '60 の5%引き 57 → 刻みで 55');
  assert.equal(two.reason, '2回続けて6回に届かなかったので −5kg');
  const three = bench(miss(17), miss(10), miss(3));
  assert.deepEqual(pick(three), [52.5, 8, 10, 2, 'down'], '60 の10%引き 54 → 52.5');
  assert.equal(three.reason, '3回続けて6回に届かなかったので −7.5kg');
});

test('届かずに軽くするときは、軽くした分だけ回数を増やす（約3%で1回。帯の中で）', () => {
  const CURL = 'ダンベルカール', BICEPS = { primary: 'biceps', secondary: ['forearm'] }; // 刻み2・10〜15回
  const curl = (kg, ...reps) => nextTarget(log(CURL, ...[17, 10, 3].map(ago => [ago, ...reps.map(n => [kg, n])])), CURL, BICEPS, 'muscle', NOW, undefined, true);
  const t = curl(10, 10, 10, 9);
  assert.deepEqual(pick(t), [8, 15, 17, 3, 'down'], '刻みが大きく、2割軽くなる。10kg を9回できる人に「8kg を10回」とは言わない');
  assert.equal(t.reason, '3回続けて10回に届かなかったので −2kg');
  assert.deepEqual(pick(curl(20, 9, 8)).slice(0, 2), [18, 11]);
  assert.deepEqual(pick(curl(10, 3, 2)).slice(0, 2), [8, 10], '帯の下限より少なくはしない');
});

test('下限に届かない: 重さを変えたら数え直す。間に別の重さの日があれば、そこで切れる', () => {
  const miss = [[60, 7], [60, 5]];
  const t = bench([24, ...miss], [17, ...miss], [10, ...same(2, 57.5, 8)], [3, ...miss]);
  assert.deepEqual([t.kg, t.reps, t.change], [60, 6, 'same']);
  assert.equal(t.reason, '前回 7・5回。まず6回ずつ');
});

test('間が空いたら、その1回だけ軽く（15〜28日は5%、29日以上は10%。必ず1刻み以上）', () => {
  const after = (ago, kg = 60, reps = 8) => bench([ago + 7, ...same(3, kg, reps)], [ago, ...same(3, kg, reps)]);
  assert.equal(after(14).change, 'same', '14日までは、ふつうに進む');
  assert.deepEqual(pick(after(15)), [55, 8, 10, 3, 'down']);
  assert.equal(after(15).reason, '15日ぶりなので、少し軽く');
  assert.equal(after(28).kg, 55);
  assert.equal(after(29, 100).kg, 90);
  assert.equal(after(29).reason, '29日ぶりなので、少し軽く');
  assert.equal(after(15, 20).kg, 17.5, '5%では1刻みに満たなくても、1刻みは軽く');
  assert.equal(bench([20, ...same(3, 60, 10)]).change, 'down', '全部できていても、空いたほうを先に見る');
  assert.deepEqual(pick(after(20, 60, 12)).slice(0, 3), [55, 12, 12], 'いつも12回の人の帯は 8〜12回');
});

test('間が空いても、前の回も15日以上空いていて、全部できていたなら軽くしない（今回の空きが、前の1.5倍以内のとき）', () => {
  const t = bench([42, ...same(3, 60, 8)], [21, ...same(3, 60, 8)]);
  assert.deepEqual(pick(t), [60, 9, 10, 3, 'same']);
  const missed = bench([42, ...same(3, 60, 8)], [21, ...same(3, 60, 5)]);
  assert.equal(missed.change, 'down', '届いていなければ、軽くする');
  assert.equal(bench([30, ...same(3, 60, 8)], [20, ...same(3, 60, 8)]).change, 'down', '前の回の間が10日なら、軽くする');
  const gaps = (before, now) => { const r = bench([now + before, ...same(3, 60, 8)], [now, ...same(3, 60, 8)]); return [r.kg, r.change]; };
  assert.deepEqual(gaps(16, 100), [52.5, 'down'], 'いつもより、ずっと長く空いた');
  assert.deepEqual(gaps(30, 100), [52.5, 'down']);
  assert.deepEqual(gaps(30, 40), [60, 'same']);
  assert.deepEqual([gaps(20, 30), gaps(20, 31)], [[60, 'same'], [52.5, 'down']], 'ちょうど1.5倍までは、軽くしない');
  assert.deepEqual([gaps(14, 20), gaps(15, 20)], [[55, 'down'], [60, 'same']], '前の回が14日までなら、間が空く種目とはみなさない');
});

test('21日ごとに全部できている種目は、60kg から下がり続けない', () => {
  let kg = 60, reps = 8;
  const days = [];
  const kgs = [];
  for (let i = 0; i < 16; i++) {
    days.push([21 * (16 - i), ...same(3, kg, reps)]);
    const now = new Date(2026, 11, 28 - 21 * (15 - i), 12);
    const t = nextTarget(log(BENCH, ...days), BENCH, CHEST, 'muscle', now);
    ({ kg, reps } = t);
    kgs.push(kg);
  }
  assert.equal(Math.min(...kgs), 55, '軽くするのは、最初の1回だけ');
  assert.ok(kgs[kgs.length - 1] > 60, `最後は伸びている: ${kgs}`);
});

test('刻みが重さの10%を超える軽い種目: 上限より2回多くできるまで、回数を増やしてから重くする', () => {
  const RAISE = 'ダンベルサイドレイズ', SIDE = { primary: 'delt_side', secondary: [] }; // 刻み2・10〜15回
  const raise = (...days) => nextTarget(log(RAISE, ...days), RAISE, SIDE, 'muscle', NOW);
  const more = raise([3, ...same(3, 8, 15)]);
  assert.deepEqual(pick(more), [8, 16, 17, 3, 'same']);
  assert.equal(more.reason, '刻みが大きいので、全部17回まで回数を増やす');
  const up = raise([3, ...same(3, 8, 17)]);
  assert.deepEqual(pick(up), [10, 10, 17, 3, 'up']);
  assert.equal(up.reason, '前回 8kg を全部17回できたので +2kg');
  assert.deepEqual(pick(raise([10, ...same(3, 8, 17)], [3, [8, 17], [8, 16], [8, 16]])), [8, 17, 17, 3, 'same'], '増やした回数に合わせて、上限まで上がっていかない');
  assert.deepEqual(pick(raise([17, ...same(3, 8, 20)], [10, ...same(3, 8, 20)], [3, ...same(3, 10, 10)])), [10, 11, 20, 3, 'same'], '重くした直後に、前の軽い重さの回数を求めない');
  assert.deepEqual(pick(raise([3, ...same(3, 20, 15)])), [22, 10, 15, 3, 'up'], 'ちょうど10%なら、ふつうに上げる');
});

test('最後のセットの RPE が9.5以上なら、上限まで届いていても、同じ重さ・同じ回数', () => {
  const t = bench([3, [60, 10, 8], [60, 10, 9], [60, 10, '9.5']]);
  assert.deepEqual(pick(t), [60, 10, 10, 3, 'same']);
  assert.match(t.reason, /ぎりぎり/);
  assert.equal(bench([3, [60, 10, 10], [60, 10, 9]]).change, 'up', '見るのは最後のセット');
  assert.equal(bench([3, [60, 10, 10], [60, 10, '']]).change, 'up');
});

test('自重: 0kg のまま、いちばん少なかった回数+1（20回まで）', () => {
  const pull = (...days) => nextTarget(log('懸垂', ...days), '懸垂', { primary: 'lats', secondary: ['biceps', 'upper_back'] }, 'muscle', NOW);
  const t = pull([3, [0, 8], [0, 7], [0, 6]]);
  assert.deepEqual(pick(t).slice(0, 2), [0, 7]);
  assert.equal(t.reason, '前回 8・7・6回。少ないセットをあと1回');
  const top = pull([3, ...same(3, 0, 20)]);
  assert.deepEqual([top.kg, top.reps, top.repsHi], [0, 20, 20]);
  assert.match(top.reason, /重り/);
  const over = pull([3, ...same(3, 0, 35)]);
  assert.equal(over.reps, 20);
  assert.equal(over.reason, '前回 全部35回できたので、重りを足すのも手');
  const long = pull([40, ...same(3, 0, 10)]);
  assert.deepEqual([long.kg, long.reps, long.change], [0, 10, 'same'], '自重は軽くできないので、前と同じ回数から');
  assert.equal(long.reason, '40日ぶりなので、前と同じ10回から');
  assert.equal(pull([116, ...same(3, 0, 10)], [100, ...same(3, 0, 10)]).reps, 10, '自重でも、いつもよりずっと長く空いたら増やさない');
  assert.equal(pull([42, ...same(3, 0, 10)], [21, ...same(3, 0, 10)]).reps, 11);
  assert.deepEqual(pick(pull([3, ...same(3, 5, 10)])), [7.5, 6, 10, 3, 'up'], '重りは体重に足す分なので、重りだけ見て「刻みが大きい」とは言わない');
});

test('基準の重さは、いちばん多く使った重さ。セット数は2〜5（ウォームアップは数えない）', () => {
  assert.equal(bench([3, [40, 10], [60, 8], [60, 8], [65, 3]]).kg, 60);
  assert.equal(bench([3, [60, 8], [65, 6]]).kg, 65, '同じ数なら重いほう');
  assert.equal(bench([3, [60, 8]]).sets, 2);
  assert.equal(bench([3, ...same(8, 60, 8)]).sets, 5);
  assert.equal(bench([3, [30, 15], ...same(4, 60, 8)]).sets, 4);
});

test('目的を自分で選んだ人の帯は、ずらさない', () => {
  const workouts = log(BENCH, [17, ...same(3, 60, 12)], [10, ...same(3, 60, 12)], [3, ...same(3, 60, 12)]);
  assert.deepEqual(pick(nextTarget(workouts, BENCH, CHEST, 'muscle', NOW)), [62.5, 8, 12, 3, 'up'], 'いつもの12回に合わせて 8〜12回');
  assert.deepEqual(pick(nextTarget(workouts, BENCH, CHEST, 'muscle', NOW, undefined, true)), [62.5, 6, 10, 3, 'up']);
  assert.deepEqual(pick(nextTarget(workouts, BENCH, CHEST, 'strength', NOW, undefined, true)), [62.5, 3, 6, 3, 'up']);
});

test('刻みを自分で決めていれば、それで上げ下げする', () => {
  const next = (sets, step, ago = 3) => nextTarget(log(BENCH, [ago, ...sets]), BENCH, CHEST, 'muscle', NOW, step);
  assert.equal(next(same(3, 60, 10), 1.25).kg, 61.25);
  assert.equal(next(same(3, 60, 10), 1.25).reason, '前回 60kg を全部10回できたので +1.25kg');
  assert.equal(next(same(3, 60, 10), 5).kg, 65);
  assert.equal(next(same(3, 60, 8), 1.25, 20).kg, 56.25);
  assert.equal(next(same(3, 47.5, 8), 5, 20).kg, 42.5, '45 ではなく、1刻み（5kg）は軽くする');
});

test('0kg には下げない: いちばん軽い重さで届かないときは、同じ重さで回数を減らす', () => {
  const light = (...days) => nextTarget(log('ダンベルカール', ...days), 'ダンベルカール', { primary: 'biceps', secondary: [] }, 'muscle', NOW, undefined, true);
  const t = light([17, [2, 4]], [10, [2, 4]], [3, [2, 4]]);
  assert.equal(t.kg, 2);
  assert.ok(t.reps >= 4 && t.reps <= t.repsHi);
  assert.equal(light([30, [1, 12]]).kg, 1);
  assert.doesNotMatch(light([30, [1, 12]]).reason, /軽く/);
});

test('変わったデータでも落ちない・NaN を返さない。上げるのは1刻みまで、回数は1〜20回', () => {
  const kgs = [0, 0.25, 1, 2, 7.5, 47.3, 60, 9999.99], reps = [1, 3, 6, 10, 12, 15, 20, 45, 32767];
  for (const ex of [BENCH, 'ダンベルカール', 'ラットプルダウン', '懸垂', '謎の種目']) for (const kg of kgs) for (const n of reps) {
    for (const ago of [0, 3, 15, 28, 29, 400]) for (const goal of ['muscle', 'strength', 'tone']) for (const chosen of [false, true]) {
      const t = nextTarget(log(ex, [ago, [kg, n, '']]), ex, undefined, goal, NOW, undefined, chosen);
      const label = JSON.stringify([ex, kg, n, ago, goal, chosen, t]);
      assert.ok([t.kg, t.reps, t.repsHi, t.sets].every(Number.isFinite), label);
      assert.ok(t.reps >= 1 && t.reps <= t.repsHi && t.repsHi <= 20 && Number.isInteger(t.reps), label);
      assert.ok(kg > 0 ? t.kg > 0 : t.kg === 0, `0kg にしない: ${label}`);
      assert.ok(t.kg <= kg + 5, label);
      assert.equal(t.change, t.kg > kg ? 'up' : t.kg < kg ? 'down' : 'same', label);
      assert.doesNotMatch(t.reason, /NaN|undefined|null|1RM|停滞/, label);
    }
  }
});

test('同じ日の2回・順番がばらばら・使えないセット', () => {
  const second = { ...day(BENCH, 3, [60, 8], [NaN, 8], [60, 0]), date: new Date(2026, 11, 25, 20).toISOString() };
  const workouts = [day(BENCH, 10, ...same(3, 57.5, 8)), second, day(BENCH, 17, ...same(3, 55, 8)), day(BENCH, 3, [60, 9], [60, 8])];
  const t = nextTarget(workouts, BENCH, CHEST, 'muscle', NOW);
  assert.deepEqual(pick(t), [60, 9, 10, 3, 'same']);
  assert.equal(t.reason, '前回 9・8・8回。少ないセットをあと1回');
  assert.deepEqual(nextTarget([...workouts].reverse(), BENCH, CHEST, 'muscle', NOW), t);
});

test('今日もうやった種目でも、次の目安を返す', () => {
  assert.deepEqual(pick(bench([0, ...same(3, 60, 8)])), [60, 9, 10, 3, 'same']);
});

test('間が空いて軽くするのは1回だけ: その回ができたら、空く前の重さに戻す', () => {
  const t = bench([31, ...same(3, 60, 8)], [10, ...same(3, 55, 8)]); // 21日空いて、55kg でやった次の回
  assert.deepEqual(pick(t), [60, 8, 10, 3, 'up']);
  assert.equal(t.reason, '21日空く前の 60kg に戻す');
  const failed = bench([31, ...same(3, 60, 8)], [10, ...same(3, 55, 5)]);
  assert.equal(failed.kg, 55, '軽くしても下限の回数に届かなかったら、戻さない');
  const own = bench([31, ...same(3, 60, 8)], [10, ...same(3, 60, 7)]);
  assert.deepEqual(pick(own).slice(0, 2), [60, 8], '自分で元の重さでやったなら、ふつうに進む');
});

test('長く空いたあとは、1回に10%までで、空く前の重さに近づける', () => {
  const first = bench([50, ...same(3, 100, 8)], [10, ...same(3, 90, 8)]);
  assert.deepEqual(pick(first).slice(0, 2), [97.5, 8]);
  assert.equal(first.reason, '40日空く前の 100kg に近づける');
  const second = bench([57, ...same(3, 100, 8)], [17, ...same(3, 90, 8)], [10, ...same(3, 97.5, 8)]);
  assert.deepEqual(pick(second).slice(0, 2), [100, 8]);
  // 戻さないまま何回も続けたら、今の重さをふだんの重さとみなす
  const settled = bench([60, ...same(3, 100, 8)], ...[20, 16, 12, 8, 4].map(ago => [ago, ...same(3, 80, 8)]));
  assert.deepEqual(pick(settled).slice(0, 2), [80, 9]);
});
