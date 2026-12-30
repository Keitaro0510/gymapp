// 伸び・横ばい・低下の見分け（src/coach/plateau.ts）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectPlateau, plateauReport } from '../src/coach/plateau.ts';

const NOW = new Date(2026, 11, 28, 12);
const PARTS = new Map([
  ['ベンチ', { primary: 'chest', secondary: ['delt_front', 'triceps'] }],
  ['フライ', { primary: 'chest', secondary: [] }],
  ['腕', { primary: 'triceps', secondary: ['chest'] }],
]);

const set = (ex, kg, reps, rpe = null) => ({ ex, kg, reps, rpe, note: '' });
/** 1日分（同じセットを count 回） */
const day = (kg, reps, { rpe = null, count = 3 } = {}) => Array.from({ length: count }, () => ({ kg, reps, rpe }));
const times = (n, sets) => Array.from({ length: n }, () => sets);
/** 古い順の days を、最後の日が end（12/27）になるように並べる。gaps は日と日の間（1つの数なら全部同じ）。返すのは新しい順 */
function log(ex, days, gaps = 7, end = 27) {
  let d = end;
  const out = [];
  for (let i = days.length - 1; i >= 0; i--) {
    out.push({ date: new Date(2026, 11, d, 19).toISOString(), sets: days[i].map(s => set(ex, s.kg, s.reps, s.rpe)) });
    d -= Array.isArray(gaps) ? gaps[i - 1] ?? 0 : gaps;
  }
  return out;
}
const check = (days, gaps, ex = '種目') => detectPlateau(log(ex, days, gaps), ex, NOW, PARTS);
const finite = r => [r.sessions, r.spanDays, r.recentBest, r.previousBest, r.topKg, r.slopePct].every(v => v === null || Number.isFinite(v));

test('伸びている: 8回で 60 → 67.5', () => {
  const r = check([60, 60, 62.5, 62.5, 65, 65, 67.5, 67.5].map(kg => day(kg, 8)));
  assert.equal(r.status, 'progress');
  assert.equal(r.sessions, 8);
  assert.equal(r.spanDays, 49);
  assert.equal(r.topKg, 67.5);
  assert.ok(r.recentBest > r.previousBest && r.slopePct > 1);
  assert.deepEqual([r.reason, r.headline, r.detail, r.advice], [null, null, null, null], '知らせるのは、横ばいと低下だけ');
});

test('横ばい: 10回ずっと 65×8（週1回）', () => {
  const r = check(times(10, day(65, 8)));
  assert.equal(r.status, 'plateau');
  assert.equal(r.headline, '9週間 65kg のまま');
  assert.equal(r.slopePct, 0);
  assert.ok(r.reason && r.detail && r.advice);
});

test('前の最高に届いていなくても、直近8回の中で1%を超えて伸びていれば progress（休んだあとの戻り）', () => {
  assert.equal(check([...times(2, day(80, 8)), ...times(4, day(60, 8)), ...times(4, day(62.5, 8))]).status, 'progress');
});

test('2回続いて初めて横ばい: 8回目は steady、9回目は candidate、10回目で plateau', () => {
  const days = [...times(3, day(60, 8)), ...times(7, day(65, 8))];
  assert.deepEqual([8, 9, 10].map(n => check(days.slice(0, n)).status), ['steady', 'candidate', 'plateau']);
  assert.equal(check(times(8, day(65, 8))).status, 'candidate', '8回しかなければ、1回前を見られない');
  assert.equal(check(days.slice(0, 9)).headline, null, 'candidate は知らせない');
});

test('回数を伸ばしている間は、横ばいと呼ばない（同じ重さで、回数の自己新）', () => {
  assert.equal(check([...times(6, day(65, 8)), ...times(2, day(65, 8)), day(65, 9), day(65, 9)]).status, 'progress');
  // 12回が続いたあと、13・14・15回に伸ばした（13回以上の日は推定1RM が出ない）
  assert.equal(check([...times(9, day(20, 12)), day(20, 13), day(20, 14), day(20, 15)]).status, 'progress');
  assert.equal(check([...times(4, day(60, 8)), ...times(4, day(60, 12))]).status, 'progress', '同じ重さで4回増えたのは、比べられる');
  // 前に 30kg のアップで 20kg×15回をやっていても、本番の 20kg で伸ばした回数は自己新
  const withWarmUp = [...day(20, 15, { count: 1 }), ...day(30, 8)];
  assert.equal(check([...times(3, withWarmUp), ...times(9, day(20, 12)), day(20, 13), day(20, 14)]).status, 'progress', 'アップのセットとは比べない');
});

test('13回以上が中心の種目は、同じ重さでの回数で比べる: 8kg で 12回 → 15回', () => {
  const r = check([12, 12, 13, 13, 14, 14, 15, 15].map(reps => day(8, reps)));
  assert.equal(r.status, 'progress');
  assert.equal(check([...times(4, day(8, 12)), ...times(4, day(8, 15))]).status, 'progress');
  const flat = check(times(10, day(8, 15)));
  assert.equal(flat.status, 'plateau');
  assert.equal(flat.headline, '9週間 8kg のまま');
  assert.deepEqual([flat.recentBest, flat.previousBest, flat.slopePct], [null, null, null]);
});

test('自重: 毎回15回のまま10回なら横ばい。回数が伸びていれば progress', () => {
  const r = check(times(10, day(0, 15)));
  assert.equal(r.status, 'plateau');
  assert.equal(r.headline, '直近8回は横ばいです', '「0kg のまま」とは書かない');
  assert.equal(check([6, 6, 7, 7, 8, 8, 9, 9].map(n => day(0, n))).status, 'progress');
  assert.equal(check([8, 8, 8, 8, 14, 14, 14, 14].map(n => day(0, n))).status, 'progress', '大きく伸びても「比べられない」にしない');
});

test('回数だけで比べる種目: 同じ重さがなければ steady。重くした直後を横ばいと呼ばない', () => {
  const old = times(3, day(14, 15)); // 前に、もっと重い記録がある
  assert.equal(check([...old, ...times(5, day(8, 15)), ...times(4, day(12, 15))]).status, 'steady');
  assert.equal(check([...old, ...times(5, day(10, 15)), ...times(4, [...day(10, 13), ...day(12, 13)])]).status, 'steady');
});

test('理由 effort: 10回目からきつさ（RPE）が 7 → 8.5', () => {
  const r = check([...times(9, day(65, 8, { rpe: 7 })), ...times(4, day(65, 8, { rpe: 8.5 }))]);
  assert.deepEqual([r.status, r.reason], ['plateau', 'effort']);
  assert.equal(r.detail, 'きつさ（RPE）が、7から8.5に上がっています');
});

test('理由 frequency: 間隔が 4日 → 9日', () => {
  const r = check(times(10, day(65, 8)), [4, 4, 4, 4, 4, 9, 9, 9, 9], 'ベンチ');
  assert.deepEqual([r.status, r.reason], ['plateau', 'frequency']);
  assert.equal(r.detail, '間隔が平均4日から9日に空いています');
  assert.equal(r.advice, '間隔を4日くらいに戻してみる');
  assert.notEqual(check(times(10, day(65, 8)), [3, 3, 3, 3, 3, 5, 5, 5, 5]).reason, 'frequency', '3日 → 5日は、空きすぎではない');
});

test('理由 sets: 1回のセット数が 4 → 2', () => {
  const r = check([...times(6, day(65, 8, { count: 4 })), ...times(4, day(65, 8, { count: 2 }))], 7, 'ベンチ');
  assert.deepEqual([r.status, r.reason], ['plateau', 'sets']);
  assert.equal(r.detail, '1回のセット数が、平均4から2に減っています');
  assert.equal(r.advice, '1回4セットに戻してみる');
});

test('理由 volume: 主の部位の、直近4週のセット数が週10未満（補助は0.5で数える）', () => {
  const bench = log('ベンチ', times(10, day(65, 8)));
  const r = detectPlateau(bench, 'ベンチ', NOW, PARTS);
  assert.deepEqual([r.status, r.reason], ['plateau', 'volume']);
  assert.equal(r.detail, '胸は、直近4週で週に平均3セットです');
  const withArms = [...bench, ...log('腕', times(4, day(20, 10, { count: 4 })))];
  assert.equal(detectPlateau(withArms, 'ベンチ', NOW, PARTS).detail, '胸は、直近4週で週に平均5セットです');
  const enough = [...bench, ...log('フライ', times(4, day(20, 10, { count: 7 })))];
  assert.notEqual(detectPlateau(enough, 'ベンチ', NOW, PARTS).reason, 'volume', '週10セットあれば、量のせいにしない');
});

test('理由 room・variation: 部位のない種目は、量を見ずに次へ進む', () => {
  const room = check(times(10, day(65, 8, { rpe: 6.5 })));
  assert.deepEqual([room.status, room.reason], ['plateau', 'room']);
  assert.match(room.detail, /6\.5/);
  const same = check(times(10, day(65, 8, { rpe: 8 })));
  assert.equal(same.reason, 'variation');
  assert.equal(same.detail, '前の4回も直近4回も、最高は65kg×8回です');
  assert.match(same.advice, /^8〜12回の帯を、4週間ためす/);
  assert.equal(check(times(10, day(65, 8))).reason, 'variation', 'RPE が1つもなくても、理由は1つ付く');
  assert.equal(check([...times(9, day(65, 8)), day(65, 8, { rpe: 6 })]).reason, 'variation', '1日だけの RPE で決めない');
});

test('variation は、いまと違う回数の帯をすすめる。自重で少ない回数の種目には、できない帯をすすめない', () => {
  assert.match(check(times(10, day(40, 11, { rpe: 8 }))).advice, /^12〜15回/);
  assert.match(check(times(10, day(8, 15, { rpe: 8 }))).advice, /^8〜12回/);
  assert.match(check(times(10, day(0, 15, { rpe: 8 }))).advice, /重りを足して/);
  const few = check(times(10, day(0, 6, { rpe: 8 })));
  assert.match(few.advice, /似た種目/);
  assert.doesNotMatch(few.advice, /回の帯/);
});

test('比べられない: 12回 → 6回に変えた（重くした）', () => {
  assert.equal(check([...times(4, day(50, 12)), ...times(4, day(60, 6))]).status, 'incomparable');
});

test('足りない: 7回・途中に30日の空き・最後の記録から29日', () => {
  const few = check(times(7, day(65, 8)));
  assert.deepEqual([few.status, few.sessions], ['insufficient', 7]);
  const gap = check(times(11, day(65, 8)), [7, 7, 7, 7, 7, 30, 7, 7, 7, 7]);
  assert.deepEqual([gap.status, gap.sessions], ['insufficient', 5], '空いたあとの5回だけを数える');
  const stale = (end) => detectPlateau(log('種目', times(10, day(65, 8)), 7, end), '種目', NOW, PARTS).status;
  assert.equal(stale(0), 'plateau', '11/30 は28日前');
  assert.equal(stale(-1), 'insufficient', '11/29 は29日前');
});

test('期間が21日に満たなければ、横ばいと言わない', () => {
  assert.equal(check(times(10, day(65, 8)), 2).status, 'steady');
  assert.equal(check(times(10, day(65, 8)), 3).status, 'plateau', '8回で21日');
});

test('下がっている: 2回続いて初めて decline。文は横ばいと分ける', () => {
  const days = [...times(8, day(65, 8)), ...times(4, day(60, 8))];
  const r = check(days);
  assert.equal(r.status, 'decline');
  assert.equal(r.headline, '直近の記録が下がっています');
  assert.ok(r.reason && r.detail && r.advice);
  assert.equal(check([...times(6, day(65, 8)), ...times(2, day(60, 8))]).status, 'candidate', '1回目は知らせない');
  // ちょうど5%下がった所（推定1RM の中央値 16 → 15.2）も、小数の誤差で外さない
  const drop = (...reps) => reps.map(n => ({ kg: 12, reps: n, rpe: null }));
  assert.equal(check([...times(9, drop(12, 11, 10)), ...times(6, drop(8, 7, 7))]).status, 'decline');
});

test('◯週間: いまの重さになってからの長さ。もっと重い日や、長い空きの前は数えない', () => {
  assert.equal(check([...times(2, day(65, 8)), day(70, 5), ...times(12, day(65, 8))]).headline, '11週間 65kg のまま');
  assert.equal(check(times(10, day(65, 8)), 3).headline, '3週間 65kg のまま', '27日 = 3週間');
  assert.equal(check([...times(4, day(62.5, 8)), ...times(7, day(65, 8))], 3).headline, '直近8回は横ばいです', '3週間に満たなければ、重さは書かない');
  assert.equal(check(times(16, day(65, 8)), [7, 7, 7, 40, ...Array(11).fill(7)]).headline, '11週間 65kg のまま');
  assert.equal(check([...times(4, day(65, 8)), ...times(6, day(62.5, 9))]).headline, '直近8回は横ばいです', '最高の重さが違えば、重さは書かない');
});

test('並びがばらばらでも、同じ日に2回やっても、同じ結果', () => {
  const workouts = log('ベンチ', times(10, day(65, 8)));
  const expected = detectPlateau(workouts, 'ベンチ', NOW, PARTS);
  assert.equal(expected.status, 'plateau');
  const shuffled = [3, 8, 0, 5, 9, 1, 7, 2, 6, 4].map(i => workouts[i]);
  assert.deepEqual(detectPlateau(shuffled, 'ベンチ', NOW, PARTS), expected);
  const split = workouts.flatMap(w => [ // 1回目に1セット、2回目に残り
    { date: w.date, sets: w.sets.slice(1) },
    { date: new Date(new Date(w.date).getTime() - 8 * 3600e3).toISOString(), sets: w.sets.slice(0, 1) },
  ]);
  assert.deepEqual(detectPlateau(split, 'ベンチ', NOW, PARTS), expected);
});

test('変わったデータでも落ちない・NaN を返さない', () => {
  const odd = [
    [], [day(65, 8)], times(10, day(0.25, 1)), times(10, day(62.5, 8, { rpe: '' })), times(10, day(62.5, 8, { rpe: '8.5' })),
    times(10, day(NaN, 8)), times(10, day(65, 0)), times(10, [...day(0, 10), ...day(5, 10)]), times(10, day(9999.99, 32767)),
    [...times(5, day(65, 8)), ...times(5, day(0, 8))], [...times(5, day(0, 8)), ...times(5, day(65, 8))],
  ];
  for (const days of odd) {
    const r = check(days, 5);
    assert.ok(finite(r), JSON.stringify(r));
  }
  assert.equal(detectPlateau([], '種目', NOW, new Map()).sessions, 0);
  assert.equal(detectPlateau(log('種目', times(10, day(65, 8))), '種目', NOW, new Map([['種目', { primary: null, secondary: [] }]])).reason, 'variation');
});

test('文: 推定1RM・重さを落とす案・「停滞」は書かない', () => {
  const results = [
    check(times(10, day(65, 8)), [4, 4, 4, 4, 4, 9, 9, 9, 9]), check([...times(6, day(65, 8, { count: 4 })), ...times(4, day(65, 8, { count: 2 }))]),
    check([...times(9, day(65, 8, { rpe: 7 })), ...times(4, day(65, 8, { rpe: 8.5 }))]), check(times(10, day(65, 8)), 7, 'ベンチ'),
    check(times(10, day(65, 8, { rpe: 6 }))), check(times(10, day(65, 8, { rpe: 8 }))), check([...times(8, day(65, 8)), ...times(4, day(60, 8))]),
  ];
  assert.deepEqual([...new Set(results.map(r => r.reason))].sort(), ['effort', 'frequency', 'room', 'sets', 'variation', 'volume'], '6つの理由を全部見ている');
  for (const r of results) {
    const text = `${r.headline} ${r.detail} ${r.advice}`;
    assert.doesNotMatch(text, /1RM|停滞|落と|軽く|減らす|null|NaN|undefined|\.0(?!\d)/, text);
  }
});

test('一覧: 直近90日にやった種目だけ。低下 → 横ばい → 伸び → ほか。同じなら、よくやった順 → 名前', () => {
  const workouts = [
    ...log('伸び', [60, 60, 62.5, 62.5, 65, 65, 67.5, 67.5].map(kg => day(kg, 8))),
    ...log('横ばい少', times(10, day(65, 8)), 8), ...log('横ばい多', times(12, day(65, 8)), 4),
    ...log('低下', [...times(8, day(65, 8)), ...times(4, day(60, 8))]),
    ...log('たまにB', times(2, day(20, 10))), ...log('たまにA', times(2, day(20, 10))),
    ...log('昔', times(10, day(65, 8)), 7, 28 - 90), ...log('ぎりぎり', [day(20, 10)], 7, 28 - 89),
  ];
  const report = plateauReport(workouts, NOW, PARTS);
  assert.deepEqual(report.map(r => r.exercise), ['低下', '横ばい多', '横ばい少', '伸び', 'たまにA', 'たまにB', 'ぎりぎり']);
  assert.deepEqual(report.find(r => r.exercise === '低下'), detectPlateau(workouts, '低下', NOW, PARTS), '1つずつ見たときと同じ');
  assert.deepEqual(plateauReport([], NOW, PARTS), []);
  assert.deepEqual(plateauReport([{ date: 'いつか', sets: [set('a', 1, 1)] }, { date: NOW.toISOString(), sets: [] }], NOW, PARTS), []);
});
