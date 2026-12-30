// 部位と時間からメニューを組む計算（src/coach/menu.ts）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MENU_PARTS, buildMenu, menuMinutes, swapOptions } from '../src/coach/menu.ts';
import { muscleRecovery } from '../src/coach/recovery.ts';
import { MUSCLES } from '../src/muscles.ts';
import { DAY, EXERCISES, NOW, ODD_EXERCISES, ODD_PARTS, PARTS, badValue, daysAgo, info, known, menuInput, oddLog, partsOf, rotationLog, sampleLog, shuffled, times } from './sample-log.mjs';

const LOG = sampleLog();
const TARGETS = ['auto', ...MENU_PARTS.map(p => p.id)];
const MINUTES = [30, 45, 60, 90];
const build = opts => buildMenu(menuInput(opts));
const names = menu => menu.items.map(i => i.ex);
const partOf = ex => MENU_PARTS.find(p => p.muscles.includes((PARTS.get(ex) ?? ODD_PARTS.get(ex)).primary)).id;
const totalSets = menu => menu.items.reduce((a, i) => a + i.sets, 0);

test('部位の分け方: 胸・背中・脚・肩・腕・腹。14部位が、どれか1つに必ず入る', () => {
  assert.deepEqual(MENU_PARTS.map(p => p.label), ['胸', '背中', '脚', '肩', '腕', '腹']);
  assert.deepEqual(MENU_PARTS.flatMap(p => p.muscles).sort(), MUSCLES.map(m => m.id).sort());
});

test('背中の45分: 4種目前後・見積もり37〜45分。背中の複合種目から始まり、最後に小さい種目', () => {
  const menu = build({ workouts: LOG, target: 'back', minutes: 45 });
  assert.equal(menu.part, 'back');
  assert.equal(menu.minutes, 45);
  assert.ok(menu.items.length >= 3 && menu.items.length <= 5, names(menu).join());
  assert.ok(menu.estMinutes >= 37 && menu.estMinutes <= 45, String(menu.estMinutes));
  assert.deepEqual(names(menu), ['ラットプルダウン', 'シーテッドロウ', 'ワンハンドダンベルロウ', 'ダンベルカール']);
  assert.equal(menu.why, '背中は9日あいています');
  assert.match(menu.items[3].reason, /^残りの時間で腕も。/);
  assert.equal(menu.items[0].reason, '前回 52.5kg を全部10回できたので +2.5kg', '次の重さと理由は、渡された関数のまま');
  assert.deepEqual([menu.items[0].kg, menu.items[0].reps, menu.items[0].repsHi, menu.items[0].change, menu.items[0].restSec], [55, 6, 10, 'up', 150]);
});

test('時間が長いほど、種目かセットが増える。見積もりは選んだ時間を超えず、余りすぎない', () => {
  for (const target of TARGETS) {
    const menus = MINUTES.map(minutes => build({ workouts: LOG, target, minutes }));
    for (const [i, m] of menus.entries()) {
      const label = `${target} ${MINUTES[i]}分: ${m.items.map(x => `${x.ex}×${x.sets}`).join('・')}（約${m.estMinutes}分）`;
      assert.ok(m.estMinutes <= MINUTES[i], label);
      assert.ok(m.estMinutes >= MINUTES[i] * 0.78, label);
      assert.equal(m.estMinutes, menuMinutes(m.items), label);
      assert.equal(new Set(names(m)).size, m.items.length, `同じ種目を2回入れない: ${label}`);
      assert.ok(m.items.every(x => x.sets >= 2 && x.sets <= 5), label);
      if (i) assert.ok(totalSets(m) > totalSets(menus[i - 1]), label);
    }
    assert.ok(menus[0].items.length < menus[2].items.length, `30分と60分で種目数が変わる: ${target}`);
  }
});

test('選んだ部位が主役: 先に並び、その中は 複合 → 単関節 → 小さい種目。1回12セットまで', () => {
  const rank = { compound: 0, isolation: 1, small: 2 };
  const { kindOf } = menuInput({ workouts: LOG });
  for (const target of TARGETS) for (const minutes of MINUTES) {
    const m = build({ workouts: LOG, target, minutes });
    const parts = names(m).map(partOf);
    const main = m.items.filter((_, i) => parts[i] === m.part);
    assert.ok(main.length >= 1, `${target} ${minutes}分`);
    assert.deepEqual(parts.slice(0, main.length), main.map(() => m.part), `${target} ${minutes}分: ${names(m)}`);
    const kinds = main.map(x => rank[kindOf(x.ex)]);
    assert.deepEqual(kinds, [...kinds].sort(), `${target} ${minutes}分: ${names(m)}`);
    assert.ok(main.filter(x => x.ex !== 'カーフレイズ').reduce((a, x) => a + x.sets, 0) <= 12, `${target} ${minutes}分`);
  }
});

test('ほかの部位の種目は、目安の時間を過ぎた（か、残り6時間以内の）部位だけ。デッドリフト・スクワットは、ついでには入れない', () => {
  const hoursLeft = new Map(muscleRecovery(LOG, PARTS, NOW).map(r => [r.muscle, r.hoursLeft]));
  let extras = 0;
  for (const target of TARGETS) for (const minutes of MINUTES) {
    const m = build({ workouts: LOG, target, minutes });
    for (const x of m.items.filter(i => partOf(i.ex) !== m.part)) {
      assert.ok(hoursLeft.get(PARTS.get(x.ex).primary) <= 6, `${target} ${minutes}分 ${x.ex}`);
      assert.doesNotMatch(x.ex, /スクワット|デッドリフト/);
      extras++;
    }
  }
  assert.ok(extras > 20, `ついでの種目が入っている: ${extras}`);
});

test('同じ動きばかりにしない: 胸の押す種目が5つあっても、フライが入る', () => {
  const exercises = known('ベンチプレス', 'ダンベルベンチプレス', 'チェストプレス', 'スミスインクラインプレス', 'チェストディップ', 'ペックデックフライ');
  const workouts = [30, 23, 16, 9].map(d => daysAgo(d, exercises.flatMap(e => times(3, e.name, 50, 8))));
  const m = build({ workouts, exercises, target: 'chest', minutes: 45 });
  assert.deepEqual(names(m).slice(0, 3), ['ベンチプレス', 'スミスインクラインプレス', 'ペックデックフライ']);
  // 背中: 縦に引く種目と、横に引く種目が両方入る
  const back = known('懸垂', 'ラットプルダウン', 'シーテッドロウ', 'ワンハンドダンベルロウ');
  const pulls = build({ workouts: [daysAgo(5, [...times(3, '懸垂', 0, 8), ...times(3, 'ラットプルダウン'), ...times(3, 'シーテッドロウ')])], exercises: back, target: 'back', minutes: 30 });
  assert.deepEqual(names(pulls).slice(0, 2), ['懸垂', 'シーテッドロウ']);
});

test('ふだんやっている種目を先に。一度だけ試した種目・90日より前の種目・まだの種目は後', () => {
  const exercises = known('アップライトロウ', 'ダンベルサイドレイズ', 'ダンベルショルダープレス', 'オーバーヘッドプレス', 'マシンラテラルレイズ');
  const usual = [...times(3, 'ダンベルショルダープレス', 16), ...times(3, 'ダンベルサイドレイズ', 8)];
  const workouts = [daysAgo(4, usual), daysAgo(11, usual), daysAgo(18, usual), daysAgo(25, usual), daysAgo(32, [...usual, ...times(3, 'アップライトロウ', 20)]), daysAgo(200, times(3, 'オーバーヘッドプレス', 30))];
  const m = build({ workouts, exercises, target: 'shoulders', minutes: 45 });
  assert.deepEqual(names(m).sort(), ['アップライトロウ', 'ダンベルサイドレイズ', 'ダンベルショルダープレス'].sort());
  assert.deepEqual(names(build({ workouts, exercises, target: 'shoulders', minutes: 30 })), ['ダンベルショルダープレス', 'ダンベルサイドレイズ']);
});

test('おまかせ: 目安の時間を過ぎた中で、いちばん長くあいた部位', () => {
  const m = build({ workouts: LOG });
  assert.deepEqual([m.part, m.why], ['back', '9日あいた背中にしました']);
  // 胸は昨日（回復中）、背中は6日前、脚は4日前
  const log = [daysAgo(1, times(4, 'ベンチプレス')), daysAgo(6, times(4, 'ラットプルダウン')), daysAgo(4, times(4, 'レッグプレス'))];
  const exercises = known('ベンチプレス', 'ラットプルダウン', 'レッグプレス');
  assert.equal(build({ workouts: log, exercises }).why, '6日あいた背中にしました');
  // 種目が登録されていない部位（肩・腕・腹）は選ばない
  assert.equal(build({ workouts: log, exercises: known('ベンチプレス', 'レッグプレス') }).part, 'legs');
});

test('おまかせ: 同じ日数なら、週のセット数が少ないほう。それも同じなら、部位の一覧の順', () => {
  const exercises = known('ベンチプレス', 'ラットプルダウン', 'レッグプレス');
  const day = (b, l, p) => [daysAgo(3, [...times(b, 'ベンチプレス'), ...times(l, 'ラットプルダウン'), ...times(p, 'レッグプレス')])];
  assert.equal(build({ workouts: day(4, 4, 2), exercises }).part, 'legs');
  assert.equal(build({ workouts: day(3, 3, 3), exercises }).part, 'chest');
});

test('おまかせ: どこも回復中なら、いちばん早く明ける部位', () => {
  const exercises = known('ベンチプレス', 'シーテッドロウ', 'レッグプレス');
  const workouts = [daysAgo(1, times(3, 'ベンチプレス')), daysAgo(1, times(3, 'レッグプレス')), daysAgo(1, times(3, 'シーテッドロウ'), { hour: 7 })];
  const m = build({ workouts, exercises });
  assert.deepEqual([m.part, m.why], ['back', 'どこも回復中です。いちばん休めているのは背中']);
  assert.ok(m.items.every(i => partOf(i.ex) === 'back'), '回復中の、ほかの部位は足さない');
});

test('おまかせ: 前の回より少し早い時刻に開いても、2日前の部位は明けたとみなす（残り6時間以内）', () => {
  const exercises = known('ベンチプレス', 'ラットプルダウン', 'レッグプレス');
  const all = hour => [daysAgo(2, [...times(3, 'ベンチプレス'), ...times(2, 'ラットプルダウン'), ...times(3, 'レッグプレス')], { hour })];
  assert.equal(build({ workouts: all(21), exercises }).why, '2日あいた背中にしました', '48時間まで、あと3時間');
  assert.equal(build({ workouts: all(21), exercises, target: 'chest' }).why, '胸は2日あいています');
  assert.equal(build({ workouts: [daysAgo(1, times(3, 'ベンチプレス')), ...all(21)], exercises, target: 'chest' }).why, '胸はまだ回復中です。目安まであと24時間');
});

test('おまかせ: 腹と、ついでのふくらはぎ・前腕に引っぱられない', () => {
  const exercises = known('ベンチプレス', 'ラットプルダウン', 'レッグプレス', 'カーフレイズ', 'クランチ');
  // 腹がいちばん長くあいていても、主役にはしない
  const log = [daysAgo(20, times(3, 'クランチ', 0, 20)), daysAgo(3, times(3, 'ベンチプレス')), daysAgo(4, times(3, 'ラットプルダウン')), daysAgo(9, times(3, 'レッグプレス')), daysAgo(3, times(3, 'カーフレイズ', 40, 15))];
  assert.equal(build({ workouts: log, exercises }).why, '9日あいた脚にしました', 'カーフレイズは、脚をやった日に数えない');
  assert.equal(build({ workouts: log, exercises: known('クランチ') }).part, 'abs', 'ほかに種目がなければ、腹');
});

test('おまかせ: 始めたばかりなら、まだの部位を。続けている人には、やっていない部位を毎回すすめない', () => {
  const exercises = known('ベンチプレス', 'ラットプルダウン', 'レッグプレス');
  assert.deepEqual([build({ exercises }).part, build({ exercises }).why], ['chest', 'まずは胸から始めます']);
  const few = [daysAgo(3, times(3, 'ベンチプレス'))];
  assert.deepEqual([build({ workouts: few, exercises }).part, build({ workouts: few, exercises }).why], ['back', 'まだ記録のない背中にしました']);
  const many = Array.from({ length: 20 }, (_, i) => daysAgo(3 + i * 3, times(3, i % 2 ? 'ベンチプレス' : 'ラットプルダウン')));
  assert.equal(build({ workouts: many, exercises }).part, 'chest', '脚の種目は、登録だけ');
});

test('おまかせを続けても偏らない: 記録がゼロの人が週3回・8週やると、胸・背中・脚が回り、腹やふくらはぎも入る', () => {
  const log = [], picked = [];
  for (let d = 0; d < 56; d++) {
    const now = new Date(2026, 8, 7 + d, 19, d % 3 ? 0 : 40); // 9/7（月）から。時刻は少しずれる
    if (![1, 3, 5].includes(now.getDay())) continue;
    const m = build({ workouts: log, now });
    picked.push(m.part);
    log.unshift({ date: now.toISOString(), sets: m.items.flatMap(i => times(i.sets, i.ex, i.kg || 20, i.reps)) });
  }
  for (const part of ['chest', 'back', 'legs']) assert.ok(picked.filter(p => p === part).length >= 6, picked.join());
  assert.ok(picked.every((p, i) => p !== picked[i - 1]), '同じ部位が続かない');
  const done = new Set(log.flatMap(w => w.sets.map(s => PARTS.get(s.ex).primary)));
  for (const m of ['abs', 'calves', 'delt_side', 'biceps', 'triceps']) assert.ok(done.has(m), m);
});

test('部位を選んだときの理由: あいた日数・まだの部位・回復中', () => {
  assert.equal(build({ workouts: LOG, target: 'legs' }).why, '脚は7日あいています');
  const chest = [daysAgo(1, times(9, 'ベンチプレス'), { hour: 14 })];
  assert.equal(build({ workouts: chest, target: 'chest' }).why, '胸はまだ回復中です。目安まであと20時間');
  assert.equal(build({ workouts: chest, target: 'legs' }).why, '脚は、まだ記録がありません');
  assert.equal(build({ target: 'legs' }).why, '脚から始めます');
});

test('初めての種目: 重さ0・帯の下限の回数・重さの探し方。自重の種目には、重さを探させない', () => {
  const m = build({ exercises: known('ダンベルカール', 'クランチ'), target: 'arms', minutes: 30 });
  const curl = m.items.find(i => i.ex === 'ダンベルカール');
  assert.deepEqual({ ...curl, seconds: 0 }, { ex: 'ダンベルカール', sets: 3, kg: 0, reps: 10, repsHi: 15, restSec: 90, change: 'first', seconds: 0, reason: '初めての種目。10回できて、あと2回はできる重さを探しましょう' });
  assert.equal(m.items.find(i => i.ex === 'クランチ').reason, '残りの時間で腹も。初めての種目。あと2回はできる所で止めましょう');
  assert.match(build({ exercises: known('ベンチプレス'), target: 'chest' }).items[0].reason, /6回できて/, '回数は、目安の回数に合わせる');
});

test('見積もり: 準備5分 ＋ 種目ごとに 90秒＋セット×40秒＋（セット−1）×休憩', () => {
  const one = { workouts: [daysAgo(5, times(3, 'ベンチプレス'))], exercises: known('ベンチプレス'), target: 'chest' };
  const m = build({ ...one, minutes: 17 });
  assert.deepEqual(m.items.map(i => [i.sets, i.seconds]), [[3, 90 + 3 * 40 + 2 * 150]]);
  assert.equal(m.estMinutes, Math.round((300 + 510) / 60));
  // 種目が1つしかなければ、セットを5まで増やして終わる（時間は余ってよい）
  assert.deepEqual(build({ ...one, minutes: 90 }).items.map(i => i.sets), [5]);
  // どんなに短くても、必ず1種目
  for (const minutes of [1, 0, 5, 10]) assert.deepEqual(build({ workouts: LOG, target: 'back', minutes }).items.map(i => [i.ex, i.sets]), [['ラットプルダウン', 2]]);
  assert.equal(build({ workouts: LOG, minutes: NaN }).minutes, 45, '時間が数でなければ、45分とみなす');
});

test('所要時間の付いた記録が5回以上あれば、その人の進み方に合わせる（0.7〜1.5倍）', () => {
  // 3種目 × 3セット。最初のセットを記録してから終わりまで、見積もりは 510×3 − 90 − 40 ＝ 1400秒
  const day = [...times(3, 'ベンチプレス'), ...times(3, 'ラットプルダウン'), ...times(3, 'レッグプレス')];
  const exercises = known('ベンチプレス', 'ラットプルダウン', 'レッグプレス');
  const first = (durations) => build({ workouts: durations.map((d, i) => daysAgo(4 + i * 2, day, { durationSec: d })), exercises, target: 'chest', minutes: 45 }).items[0];
  const pace = durations => first(durations).seconds / (90 + first(durations).sets * 40 + (first(durations).sets - 1) * 150);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.005, `${a} ≒ ${b}`);
  near(pace([1680, 1680, 1680, 1680, 1680]), 1.2);
  near(pace([1680, 1680, 1680, 1680]), 1);                                  // 4回では補正しない
  near(pace([1680, 1680, 1680, 1680, null, undefined, 0]), 1);              // 所要時間なしは数えない
  near(pace([1680, 1680, 1680, 1680, 1680, 20000, 60]), 1.2);               // 止め忘れ・あとからまとめて入力した回に引っぱられない
  near(pace([9000, 9000, 9000, 9000, 9000]), 1.5);
  near(pace([600, 600, 600, 600, 600]), 0.7);
});

test('外した種目は入れない。部位のない種目は選ばない。種目がなければ null', () => {
  const m = build({ workouts: LOG, target: 'back', exclude: ['ラットプルダウン', 'ダンベルカール'] });
  assert.ok(!names(m).includes('ラットプルダウン') && !names(m).includes('ダンベルカール'));
  assert.equal(names(m)[0], 'シーテッドロウ');
  const withUnset = [...known('ベンチプレス'), info('部位のない種目', null)];
  for (const minutes of MINUTES) assert.deepEqual(names(build({ exercises: withUnset, minutes })), ['ベンチプレス']);
  assert.equal(build({ exercises: [] }), null);
  assert.equal(build({ exercises: [info('部位のない種目', null)] }), null);
  assert.equal(build({ exercises: known('ベンチプレス'), target: 'back' }), null, '選んだ部位の種目がない');
  assert.equal(build({ exercises: known('ベンチプレス'), exclude: ['ベンチプレス'] }), null, '全部外した');
});

test('替えられる種目: 同じ部位で、メニューにないもの。同じ筋肉を先に、セット数は元のまま', () => {
  const input = menuInput({ workouts: LOG, target: 'back', minutes: 30 });
  const menu = buildMenu(input);
  assert.deepEqual(names(menu).slice(0, 2), ['ラットプルダウン', 'シーテッドロウ']);
  const options = swapOptions(menu, 'ラットプルダウン', input);
  assert.deepEqual(options.map(o => o.ex), ['ワンハンドダンベルロウ', '懸垂']);
  assert.ok(options.every(o => o.sets === menu.items[0].sets && o.seconds > 0 && !o.reason.startsWith('残りの時間で')));
  assert.deepEqual(swapOptions(menu, 'シーテッドロウ', { ...input, exclude: ['ワンハンドダンベルロウ'] }).map(o => o.ex), ['懸垂', 'ワンハンドダンベルロウ'], '一度外した種目は、最後に出す');
  assert.deepEqual(swapOptions(menu, 'ベンチプレス', input), [], 'メニューにない種目');
  assert.equal(badValue(options), null);
});

test('同じ入力なら同じ結果。渡す順番が変わっても同じ。渡したものは書き換えない', () => {
  for (const target of TARGETS) {
    const workouts = sampleLog(), before = JSON.stringify(workouts);
    const a = build({ workouts, target, minutes: 60 });
    assert.ok(a.items.length > 1);
    assert.deepEqual(build({ workouts, target, minutes: 60 }), a);
    assert.deepEqual(build({ workouts: shuffled(workouts), target, minutes: 60 }), a);
    assert.equal(JSON.stringify(workouts), before);
  }
});

test('変わったデータ・始めたばかり・ほかの分け方でも、落ちず、おかしな数を出さない', () => {
  const PPL = [[...DAY.chest, ...DAY.shoulders.slice(0, 2)], [...DAY.back, DAY.shoulders[2]], DAY.legs];
  const FULL = [[DAY.legs[0], DAY.chest[0], DAY.back[0]], [DAY.legs[1], DAY.shoulders[0], DAY.back[1]]];
  const cases = {
    変わったデータ: { workouts: oddLog(), exercises: ODD_EXERCISES, partsByName: ODD_PARTS },
    記録なし: { workouts: [] },
    '1件だけ': { workouts: [daysAgo(0, times(1, 'クランチ', 0, 0))] },
    押す引く脚で週6: { workouts: rotationLog({ rotation: PPL, weekdays: [1, 2, 3, 4, 5, 6], count: 60 }) },
    全身で週3: { workouts: rotationLog({ rotation: FULL, weekdays: [1, 3, 5], count: 40 }) },
  };
  for (const [label, c] of Object.entries(cases)) for (const target of TARGETS) for (const minutes of [5, ...MINUTES, 240]) {
    const m = build({ ...c, target, minutes });
    if (!m) { assert.equal(label, '変わったデータ'); continue; }
    assert.equal(badValue(m), null, `${label} ${target} ${minutes}分`);
    assert.ok(m.items.length >= 1 && (minutes < 20 || m.estMinutes <= minutes), `${label} ${target} ${minutes}分: 約${m.estMinutes}分`);
  }
});
