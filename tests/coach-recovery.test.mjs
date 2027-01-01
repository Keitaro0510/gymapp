// 回復の目安（src/coach/recovery.ts）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { muscleRecovery, recoveryLevels } from '../src/coach/recovery.ts';
import { DEFAULT_PARTS, MUSCLES } from '../src/muscles.ts';
import { NOW, ODD_PARTS, PARTS, badValue, daysAgo, oddLog, sampleLog, shuffled, times } from './sample-log.mjs';

const HOUR = 3600 * 1000;
/** NOW の h 時間前の記録 */
const ago = (h, ...sets) => ({ date: new Date(NOW.getTime() - h * HOUR).toISOString(), sets: sets.flat() });
const of = (workouts, muscle, now = NOW, parts = PARTS) => muscleRecovery(workouts, parts, now).find(r => r.muscle === muscle);
const bench = (n, rpe = null) => times(n, 'ベンチプレス', 60, 10, rpe); // 胸。補助: 肩（前部）・上腕三頭筋
const squat = n => times(n, 'バーベルスクワット', 100, 5);

test('記録がなければ、15部位すべて none（進み 1・残り 0）。部位の一覧の順', () => {
  const r = muscleRecovery([], PARTS, NOW);
  assert.deepEqual(r.map(x => x.muscle), MUSCLES.map(m => m.id));
  for (const x of r) assert.deepEqual([x.stage, x.progress, x.hoursLeft, x.lastAt], ['none', 1, 0, null]);
});

test('主で使った部位は48時間、10セット以上なら72時間、補助だけなら24時間', () => {
  const nine = of([ago(24, bench(9))], 'chest');
  assert.deepEqual([nine.stage, nine.hoursLeft, nine.progress], ['recovering', 24, 0.5]);
  assert.equal(nine.lastAt.getTime(), NOW.getTime() - 24 * HOUR);
  const ten = of([ago(24, bench(10))], 'chest');
  assert.deepEqual([ten.stage, ten.hoursLeft], ['recovering', 48]);
  const sub = of([ago(24, bench(10))], 'triceps');
  assert.deepEqual([sub.stage, sub.hoursLeft, sub.progress], ['ready', 0, 1], '補助だけの24時間後');
  assert.equal(of([ago(24, bench(9))], 'lats').stage, 'none', '使っていない部位は none のまま');
});

test('段階: 進みが 1/3 より前は直後、目安の時間までは回復中、過ぎたら ready', () => {
  assert.equal(of([ago(0, bench(3))], 'chest').stage, 'just');
  assert.equal(of([ago(0, bench(3))], 'chest').progress, 0);
  assert.equal(of([ago(15.9, bench(3))], 'chest').stage, 'just');
  assert.equal(of([ago(16, bench(3))], 'chest').stage, 'recovering', '48時間の 1/3');
  const almost = of([ago(47.9, bench(3))], 'chest');
  assert.deepEqual([almost.stage, almost.hoursLeft], ['recovering', 1], '残りは切り上げ。回復中なのに 0 とは出さない');
  const over = of([ago(48, bench(3))], 'chest');
  assert.deepEqual([over.stage, over.hoursLeft], ['ready', 0]);
  assert.equal(of([ago(2000, bench(3))], 'chest').progress, 1, '1 を超えない');
});

test('RPE の中央値が9以上なら12時間延びる。文字の RPE も数え、空・範囲外は数えない。上限は72時間', () => {
  assert.equal(of([ago(24, bench(9, '9'))], 'chest').hoursLeft, 36);
  assert.equal(of([ago(24, bench(9, 8.5))], 'chest').hoursLeft, 24);
  assert.equal(of([ago(24, bench(6, ''), bench(1, 9.5))], 'chest').hoursLeft, 36, '空の RPE は、中央値に入れない');
  assert.equal(of([ago(24, bench(6, 'abc'), bench(1, 99))], 'chest').hoursLeft, 24, '読めない RPE は、なかったことにする');
  assert.equal(of([ago(24, bench(1, 10), bench(2, 7))], 'chest').hoursLeft, 24, '1セットだけきつくても、中央値は7');
  assert.equal(of([ago(24, bench(12, 10))], 'chest').hoursLeft, 48, '48+24+12 でも 72 まで');
});

test('デッドリフト・スクワットを3セット以上やった回は、その種目の主の部位が72時間', () => {
  assert.equal(of([ago(24, squat(3))], 'quads').hoursLeft, 48);
  assert.equal(of([ago(24, squat(2))], 'quads').hoursLeft, 24, '2セットなら、ふつうの48時間');
  assert.equal(of([ago(20, squat(3))], 'glutes').hoursLeft, 4, '補助の部位は24時間のまま');
  assert.equal(of([ago(24, squat(2), times(4, 'レッグプレス'))], 'quads').hoursLeft, 24, 'ほかの種目のセットは足さない');
  const rdl = new Map([['ルーマニアンデッドリフト', { primary: 'hamstrings', secondary: ['glutes'] }]]);
  assert.equal(of([ago(24, times(3, 'ルーマニアンデッドリフト'))], 'hamstrings', NOW, rdl).hoursLeft, 48);
});

test('脊柱起立筋だけは、重い種目の補助でも主の部位と同じに数える（24時間で「過ぎました」と言わない）', () => {
  const left = (n, m) => of([ago(25, times(n, 'デッドリフト', 100, 5))], m, NOW, new Map(Object.entries(DEFAULT_PARTS))).hoursLeft;
  assert.deepEqual(['glutes', 'erector', 'hamstrings'].map(m => left(3, m)), [47, 47, 0], '臀部（主）と同じ72時間。ほかの補助は24時間のまま');
  assert.equal(left(2, 'erector'), 23, '2セットなら、ふつうの48時間');
  const rdl = m => of([ago(25, times(3, 'ルーマニアンデッドリフト', 80, 8))], m, NOW, new Map(Object.entries(DEFAULT_PARTS))).hoursLeft;
  assert.deepEqual(['hamstrings', 'erector', 'glutes'].map(rdl), [47, 47, 0], 'ルーマニアンも同じ。主はハムストリング');
  const row = new Map([['ベントオーバーロウ', { primary: 'lats', secondary: ['erector'] }]]);
  assert.equal(of([ago(20, times(3, 'ベントオーバーロウ'))], 'erector', NOW, row).hoursLeft, 4, '重い種目でなければ、ほかの補助と同じ24時間');
});

test('いちばん遅く明ける回で決める。lastAt は、補助も入れた最後の日時', () => {
  // 40時間前に胸を10セット（72時間 → 残り32）、10時間前に胸を3セット（48時間 → 残り38）
  assert.equal(of([ago(40, bench(10)), ago(10, bench(3))], 'chest').hoursLeft, 38);
  // 67時間前（3日前の23時）に胸を10セット（72時間 → 残り5）、47時間前（おとといの19時）に胸を3セット（48時間 → 残り1）
  assert.equal(of([ago(67, bench(10)), ago(47, bench(3))], 'chest').hoursLeft, 5, '新しい回のほうが先に明けることもある');
  // 三頭: 30時間前に主で3セット（48時間 → 残り18）、12時間前に補助（24時間 → 残り12）
  const t = of([ago(30, times(3, 'トライセプスプレスダウン')), ago(12, bench(3))], 'triceps');
  assert.deepEqual([t.hoursLeft, t.stage], [18, 'recovering']);
  assert.equal(t.lastAt.getTime(), NOW.getTime() - 12 * HOUR);
});

test('同じ日に2回に分けて記録しても、1回として数える（あとの時刻から）', () => {
  const day = [daysAgo(1, bench(5), { hour: 9 }), daysAgo(1, bench(5), { hour: 18 })];
  assert.equal(of(day, 'chest').hoursLeft, 48, '5＋5＝10セットなので72時間。18時から24時間たった');
  // 日をまたいだ2回は、別の回（それぞれ48時間）
  const night = [daysAgo(2, bench(5), { hour: 23, minute: 50 }), daysAgo(1, bench(5), { hour: 0, minute: 10 })];
  assert.equal(of(night, 'chest', new Date(2026, 11, 29, 0, 10)).hoursLeft, 48);
});

test('明日より先の記録は数えない。今日の少し先の時刻（時計のずれ）は、今のこととして数える', () => {
  assert.equal(of([daysAgo(-1, bench(9))], 'chest').stage, 'none');
  const skew = of([daysAgo(0, bench(9), { hour: 18, minute: 5 })], 'chest');
  assert.deepEqual([skew.stage, skew.hoursLeft, skew.progress], ['just', 48, 0]);
});

test('渡す順番が変わっても同じ答え。変わったデータでも落ちない', () => {
  const log = sampleLog();
  assert.deepEqual(muscleRecovery(shuffled(log), PARTS, NOW), muscleRecovery(log, PARTS, NOW));
  const odd = muscleRecovery(oddLog(), ODD_PARTS, NOW);
  assert.equal(badValue(odd), null);
  assert.equal(odd.find(r => r.muscle === 'biceps').lastAt.getTime(), new Date(2026, 11, 29, 0, 1).getTime(), '懸垂の補助（0kg でも数える）');
  assert.equal(of([{ date: 'こわれた日時', sets: bench(3) }], 'chest').stage, 'none');
  assert.ok(muscleRecovery([daysAgo(1, times(3, '部位のない種目'))], PARTS, NOW).every(r => r.stage === 'none'));
});

test('アバターの濃さ: 進みをそのまま使う（1 = 目安の時間を過ぎた）', () => {
  const levels = recoveryLevels(muscleRecovery([ago(24, bench(9))], PARTS, NOW));
  assert.equal(levels.chest, 0.5);
  assert.equal(levels.triceps, 1);
  assert.equal(levels.lats, 1, '記録がない部位も 1');
  assert.equal(Object.keys(levels).length, MUSCLES.length);
  // 脊柱起立筋は、広背筋と僧帽筋の下。記録がなければ、上の筋肉と同じ。記録があれば、自分の進み
  const back = ago(24, times(3, 'ラットプルダウン')), dead = new Map([...PARTS, ['デッドリフト', DEFAULT_PARTS['デッドリフト']]]);
  assert.equal(recoveryLevels(muscleRecovery([back], PARTS, NOW)).erector, 0.5, '背中の日の翌日: 広背筋と同じ');
  assert.equal(recoveryLevels(muscleRecovery([ago(200, times(3, 'デッドリフト', 100, 5)), back], dead, NOW)).erector, 1);
});
