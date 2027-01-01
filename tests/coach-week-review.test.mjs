// 週の講評に使う数と、Claude の講評がないときの文（src/coach/week-review.ts）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localReview, weekFacts } from '../src/coach/week-review.ts';
import { NOW, ODD_PARTS, PARTS, badValue, oddLog, sampleLog, set, shuffled, times } from './sample-log.mjs';

const MONDAY = new Date(2026, 11, 21); // 12/21（月）〜12/27（日）
const on = (d, sets, hour = 19) => ({ date: new Date(2026, 11, d, hour).toISOString(), sets }); // 12月 d 日（0 以下なら11月）
const facts = (workouts, weekStart = MONDAY, plateaus = [], partsByName = PARTS) => weekFacts({ workouts, partsByName, weekStart, plateaus });
const sentences = s => s.split('。').length - 1;

test('月曜から日曜までの数と、その前の週。週の途中の日付を渡しても、その週とみなす', () => {
  const log = [
    on(21, times(4, 'ベンチプレス', 50), 0), on(23, times(3, 'ラットプルダウン', 40), 7), on(23, times(2, 'クランチ', 0, 20)), on(27, times(3, 'レッグプレス', 100), 23),
    on(28, times(9, 'ベンチプレス', 50), 0), on(20, times(5, 'ベンチプレス', 50), 23), on(13, times(9, 'ベンチプレス', 50)),
  ];
  const f = facts(log);
  assert.deepEqual([f.weekStart.getTime(), f.days, f.sets, f.volume], [MONDAY.getTime(), 3, 12, 6200]);
  assert.deepEqual(f.prev, { days: 1, sets: 5, volume: 2500 });
  assert.deepEqual(facts(log, new Date(2026, 11, 24, 15)), f);
  const n = Object.fromEntries(f.muscles.map(m => [m.muscle, m.sets]));
  assert.deepEqual([n.chest, n.lats, n.quads, n.triceps, n.abs, f.muscles.length], [4, 3, 3, 2, 2, 15]);
  assert.deepEqual(f.parts, [{ part: 'chest', sets: 4 }, { part: 'back', sets: 3 }, { part: 'legs', sets: 3 }, { part: 'abs', sets: 2 }]);
});

test('更新: その週に最高の重さが上がった種目。推定1RM は使わない', () => {
  const log = [on(14, [set('ベンチプレス', 62.5, 8), set('ラットプルダウン', 50, 10)]), on(22, [set('ベンチプレス', 65, 3), set('ラットプルダウン', 50, 20)])];
  assert.deepEqual(facts(log).records, [{ name: 'ベンチプレス', kg: 65, gain: 2.5 }]);
  assert.doesNotMatch(JSON.stringify(facts(log)) + localReview(facts(log), 3), /1RM|推定/);
});

test('この週になかった部位: ふだん（直近90日に）主に鍛えていて、この週は補助でも使っていない部位', () => {
  const log = [on(22, times(3, 'ベンチプレス')), on(8, times(3, 'トライセプスプレスダウン')), on(9, times(3, 'レッグカール')), { date: new Date(2026, 7, 1).toISOString(), sets: times(3, 'クランチ', 0) }];
  assert.deepEqual(facts(log).missed, ['hamstrings'], '三頭はベンチプレスで使った。腹は90日より前');
});

test('横ばいの種目: 2回続いたものだけ。この週にやった種目を先に', () => {
  const p = (exercise, status = 'plateau') => ({ exercise, status });
  const f = facts([on(22, times(3, 'ベンチプレス'))], MONDAY, [p('レッグプレス'), p('ラットプルダウン', 'candidate'), p('ベンチプレス'), p('シーテッドロウ', 'decline')]);
  assert.deepEqual(f.plateaus, ['ベンチプレス', 'レッグプレス']);
});

test('いちばんあいている部位: 週の終わり（日曜）までに7日以上。ふだんやっている部位だけ', () => {
  const log = [on(22, times(3, 'ベンチプレス')), on(18, times(3, 'ラットプルダウン')), on(13, times(3, 'レッグプレス')), { date: new Date(2026, 7, 1).toISOString(), sets: times(3, 'スミスショルダープレス') }];
  assert.deepEqual(facts(log).gap, { part: 'legs', days: 14 });
  assert.equal(facts([on(22, times(3, 'ベンチプレス')), on(21, times(3, 'レッグプレス'))]).gap, null);
  assert.equal(facts([]).gap, null);
});

test('文: 計画の例のとおり', () => {
  const f = { weekStart: MONDAY, days: 3, sets: 42, volume: 6300, prev: { days: 2, sets: 30, volume: 5000 }, records: [{ name: 'ベンチプレス', kg: 65, gain: 2.5 }], muscles: [], parts: [{ part: 'chest', sets: 20 }], missed: [], plateaus: [], gap: { part: 'legs', days: 14 } };
  assert.equal(localReview(f, 3), '今週は3日・42セット、合計6.3tでした。先週より1日多く、目標の3日に届いています。ベンチプレスは65kgに更新。脚が14日あいているので、来週は脚から始めるのがおすすめです。');
  assert.equal(localReview(f, 3, 'later'), '先週は3日・42セット、合計6.3tでした。その前の週より1日多く、目標の3日に届いています。ベンチプレスは65kgに更新。脚が14日あいているので、今週は脚から始めるのがおすすめです。', '次の週に入ってから見るとき');
});

const base = { weekStart: MONDAY, days: 2, sets: 24, volume: 850, prev: { days: 2, sets: 24, volume: 850 }, records: [], muscles: [], parts: [{ part: 'back', sets: 14 }, { part: 'chest', sets: 10 }], missed: [], plateaus: [], gap: null };
const say = (extra = {}, goal = 3, reading) => localReview({ ...base, ...extra }, goal, reading);

test('文: 重さの書き方。不要な 0 を付けない。1t 未満は kg、自重だけなら合計を書かない', () => {
  assert.match(say(), /^今週は2日・24セット、合計850kgでした。/);
  assert.match(say({ volume: 6000 }), /合計6tでした。/);
  assert.match(say({ volume: 12345.5 }), /合計12.3tでした。/);
  assert.match(say({ volume: 0 }), /^今週は2日・24セットでした。/);
  assert.match(say({ records: [{ name: 'ラットプルダウン', kg: 62.5, gain: 2.5 }] }), /ラットプルダウンは62.5kgに更新。/);
});

test('文: 事実に合わせて変わる', () => {
  assert.match(say({}, 2), /先週に続いて、目標の2日に届いています。/);
  assert.match(say({ prev: { days: 0, sets: 0, volume: 0 } }, 2), /。目標の2日に届いています。/);
  assert.match(say({ prev: { days: 1, sets: 9, volume: 300 } }), /先週より1日多くできました。/);
  assert.match(say({ prev: { days: 3, sets: 20, volume: 900 } }), /。先週より4セット多めです。/);
  assert.match(say({ records: [{ name: 'A', kg: 60, gain: 5 }, { name: 'B', kg: 40, gain: 2.5 }] }), /Aは60kg、Bは40kgに更新。/);
  assert.match(say({ records: ['A', 'B', 'C'].map(name => ({ name, kg: 60, gain: 5 })) }), /Aの60kgなど、3種目で重さを更新。/);
  assert.match(say({ plateaus: ['ベンチプレス'] }), /ベンチプレスは、直近8回が横ばいです。/);
  assert.match(say({ volume: 1000 }), /合計の重さは、先週より18%多めです。/);
  assert.match(say(), /。いちばん多かったのは背中の14セット。/);
  assert.match(say({ missed: ['calves', 'hamstrings'] }), /来週は、今週なかったハムストリングも入れてみましょう。$/);
  assert.match(say({ parts: [{ part: 'back', sets: 14 }, { part: 'chest', sets: 3 }] }), /来週は、3セットだった胸を少し増やすのもよさそうです。$/);
  assert.match(say(), /来週は3日をめざしましょう。$/);
});

test('文: 「いちばん多かったのは脚」と「脚が◯日あいている」を続けて言わない（カーフレイズだけの週）', () => {
  const calves = { ...base, parts: [{ part: 'legs', sets: 3 }], gap: { part: 'legs', days: 12 } };
  assert.equal(localReview(calves, 0), '今週は2日・24セット、合計850kgでした。脚が12日あいているので、来週は脚から始めるのがおすすめです。');
  assert.match(say({ parts: [{ part: 'legs', sets: 3 }], gap: { part: 'back', days: 12 } }), /いちばん多かったのは脚の3セット。背中が12日あいているので/);
  // 本物の記録から: 12/15 にスクワット、12/24 はカーフレイズだけ
  const log = [on(1, times(4, 'バーベルスクワット', 60, 8)), on(8, times(4, 'バーベルスクワット', 60, 8)), on(15, times(4, 'バーベルスクワット', 60, 8)), on(24, times(3, 'カーフレイズ', 40, 12))];
  const f = facts(log);
  assert.deepEqual([f.parts, f.gap], [[{ part: 'legs', sets: 3 }], { part: 'legs', days: 12 }]);
  assert.doesNotMatch(localReview(f, 3), /いちばん多かった/);
});

test('文: 減った週も責めない。記録のない週は、休みとして書く', () => {
  const less = say({ days: 1, sets: 8, prev: { days: 4, sets: 50, volume: 9000 } });
  assert.equal(less, '今週は1日・8セット、合計850kgでした。いちばん多かったのは背中の14セット。来週は2日をめざしましょう。');
  const none = { days: 0, sets: 0, volume: 0, parts: [] };
  assert.equal(say(none), '今週は記録のない週でした。休む週があっても大丈夫です。来週は、1日からで十分です。');
  assert.equal(say({ ...none, gap: { part: 'back', days: 16 } }), '今週は記録のない週でした。休む週があっても大丈夫です。来週は背中から、軽めに始めるのがおすすめです。');
  assert.equal(say({ ...none, prev: { days: 0, sets: 0, volume: 0 } }, 3, 'later'), '先週は記録のない週でした。今週は、1日からで十分です。');
});

test('文: 何週続けて読んでも、同じ文ばかりにならない。2〜4文で、おかしな値も断定もない', () => {
  const log = sampleLog(), seen = [];
  for (let i = 0; i < 16; i++) {
    const weekStart = new Date(2026, 11, 28 - 7 * i);
    for (const goal of [2, 3, 0, NaN]) {
      const f = facts(log, weekStart), s = localReview(f, goal);
      assert.equal(badValue(f), null);
      assert.equal(badValue(s), null);
      assert.ok(sentences(s) >= 2 && sentences(s) <= 4, s);
      assert.doesNotMatch(s, /回復しました|停滞|サボ|怠|べき|少なすぎ|足りません|1RM|\.0/);
      if (goal === 3) seen.push(s.replace(/[\d.]+/g, '#'));
    }
  }
  assert.ok(new Set(seen).size >= 8, `${new Set(seen).size}通り`);
  // 事実が同じでも、週が変わると結びの文が変わる
  const flat = [0, 1, 2].map(i => localReview({ ...base, days: 3, weekStart: new Date(2026, 11, 7 + 7 * i) }, 3));
  assert.equal(new Set(flat).size, 3);
});

test('渡す順番が変わっても同じ。変わったデータでも落ちない', () => {
  const log = sampleLog();
  assert.deepEqual(facts(shuffled(log)), facts(log));
  for (let i = -1; i < 20; i++) {
    const f = facts(oddLog(), new Date(2026, 11, 28 - 7 * i), [], ODD_PARTS);
    assert.equal(badValue(f), null);
    assert.equal(badValue(localReview(f, 3)), null);
  }
  assert.ok(NOW > MONDAY);
});

test('アプリの外（UTC で動くサーバー）にも写して使える: 読み込むのは計算のファイルだけ。画面・保存・今の時刻に触れない', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const allowed = /^src\/(coach\/[a-z-]+|stats|load|muscles|types)\.ts$/;
  const seen = new Set(), queue = ['src/coach/week-review.ts'];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    assert.match(file, allowed);
    const code = readFileSync(join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.doesNotMatch(code, /new Date\(\)|Date\.now|localStorage|document\.|window\.|\bstate\b|fetch\(/, file);
    for (const [, path] of code.matchAll(/from '([^']+)'/g)) queue.push(normalize(join(dirname(file), path)));
  }
  assert.ok(seen.size >= 6, [...seen].join());
});
