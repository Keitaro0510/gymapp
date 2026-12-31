// 今日の画面のひとこと（src/coach/message.ts）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMenu } from '../src/coach/menu.ts';
import { coachMessage } from '../src/coach/message.ts';
import { muscleRecovery } from '../src/coach/recovery.ts';
import { NOW, ODD_EXERCISES, ODD_PARTS, PARTS, badValue, daysAgo, known, menuInput, oddLog, partsOf, sampleLog, set, shuffled, times } from './sample-log.mjs';

const THREE = known('ベンチプレス', 'ラットプルダウン', 'レッグプレス');
const say = ({ workouts, partsByName = partsOf(THREE), plateaus = [], weeklyGoal = 3, now = NOW, ...rest }) =>
  coachMessage({ workouts, partsByName, recovery: muscleRecovery(workouts, partsByName, now), plateaus, weeklyGoal, now, ...rest });
const text = m => `${m.eyebrow}|${m.headline}|${m.part}`;
const plateau = (exercise, extra = {}) => ({ exercise, status: 'plateau', sessions: 8, spanDays: 28, recentBest: 80, previousBest: 80, topKg: 65, slopePct: 0, reason: null, headline: '3週間 65kg のまま', detail: null, advice: null, ...extra });
const bench = (d, n = 3) => daysAgo(d, times(n, 'ベンチプレス'));
const pull = (d, n = 3) => daysAgo(d, times(n, 'ラットプルダウン'));
const legs = (d, n = 3) => daysAgo(d, times(n, 'レッグプレス'));

test('記録がなければ、最初の1セットを案内する（種目がまだなくても同じ）', () => {
  assert.equal(text(say({ workouts: [] })), '記録はまだありません。|最初の1セットを記録しましょう|null');
  assert.equal(say({ workouts: [], partsByName: new Map() }).headline, '最初の1セットを記録しましょう');
  assert.equal(say({ workouts: [daysAgo(3, []), bench(-1)] }).headline, '最初の1セットを記録しましょう', 'セットのない記録・明日の記録だけ');
});

test('今日もうやったら、その部位とセット数。部位は2つまで、多ければ全部のセット数', () => {
  assert.equal(text(say({ workouts: [bench(0, 12)] })), '今日は胸を12セット|おつかれさまでした|null');
  assert.equal(say({ workouts: [daysAgo(0, times(4, 'ベンチプレス'), { hour: 7 }), daysAgo(0, times(9, 'ラットプルダウン'))] }).eyebrow, '今日は背中と胸を13セット', '同じ日の2回は足す。多い順');
  assert.equal(say({ workouts: [daysAgo(0, [...times(3, 'ベンチプレス'), ...times(3, 'ラットプルダウン'), ...times(3, 'レッグプレス')])] }).eyebrow, '今日は全部で9セット');
  assert.equal(say({ workouts: [daysAgo(0, [...times(3, 'ベンチプレス'), ...times(2, '部位のない種目')])] }).eyebrow, '今日は全部で5セット');
});

test('6日以上あいて、休めている部位があれば、その部位', () => {
  assert.equal(text(say({ workouts: [bench(1), pull(6), legs(3)] })), '背中が6日あいています。|今日は背中がおすすめ|back');
  assert.equal(text(say({ workouts: [bench(1), pull(6), legs(9)] })), '脚が9日あいています。|今日は脚がおすすめ|legs');
});

test('6日たっていなければ: 目標まであと1日 → その部位の横ばいの種目 → あいた日数', () => {
  // NOW は水曜。月曜に背中をやって、今週は1日
  const log = [pull(2), bench(4), legs(3)];
  assert.equal(text(say({ workouts: log, weeklyGoal: 2 })), '今週はあと1日で、目標の2日です。|今日は胸がおすすめ|chest');
  assert.equal(text(say({ workouts: log, plateaus: [plateau('ラットプルダウン'), plateau('ベンチプレス')] })), 'ベンチプレス: 3週間 65kg のまま|今日は胸がおすすめ|chest', 'すすめる部位の種目だけ');
  assert.equal(say({ workouts: log, plateaus: [plateau('ベンチプレス', { headline: null })] }).eyebrow, 'ベンチプレス: 直近8回は横ばいです');
  assert.equal(say({ workouts: log, plateaus: [plateau('ベンチプレス', { status: 'candidate' })] }).eyebrow, '胸は4日あいています。', 'まだ知らせない段階');
  assert.equal(say({ workouts: log }).eyebrow, '胸は4日あいています。');
  assert.equal(say({ workouts: log, weeklyGoal: 1 }).eyebrow, '胸は4日あいています。', '目標に届いたあと');
});

test('まだ記録のない部位（始めたばかり）', () => {
  assert.equal(text(say({ workouts: [bench(3)] })), '背中は、まだ記録がありません。|今日は背中がおすすめ|back');
});

test('どこも回復中なら、休むか軽めに。いちばん早く明ける部位と、残りの時間を添える', () => {
  assert.equal(text(say({ workouts: [bench(1), legs(1), daysAgo(1, times(3, 'ラットプルダウン'), { hour: 7 })] })), 'どこも回復中です。背中はあと13時間。|今日は休むか、軽めに|null');
  // 残り6時間以内なら、すすめる（メニューと同じ決まり）
  assert.equal(say({ workouts: [daysAgo(2, [...times(3, 'ベンチプレス'), ...times(3, 'ラットプルダウン'), ...times(3, 'レッグプレス')], { hour: 21 })] }).headline, '今日は胸がおすすめ');
});

test('久しぶりのときは、日数で責めず、軽めから戻す', () => {
  assert.equal(text(say({ workouts: [bench(20), pull(23), legs(26)] })), '前の記録から20日。軽めから戻しましょう。|今日は脚がおすすめ|legs');
  assert.equal(say({ workouts: [bench(14), pull(15), legs(17)] }).eyebrow, '脚が17日あいています。');
});

test('部位の付いた種目がなければ、部位を付ける案内', () => {
  const m = say({ workouts: [bench(3)], partsByName: new Map() });
  assert.deepEqual([m.headline, m.part], ['種目に部位を付けましょう', null]);
});

test('消した種目しかない部位は、すすめない（種目の一覧を渡したとき）', () => {
  const workouts = [bench(1), pull(8), legs(5)];
  assert.equal(say({ workouts }).part, 'back');
  assert.equal(say({ workouts, exercises: known('ベンチプレス', 'レッグプレス') }).part, 'legs');
});

test('おまかせのメニューと、すすめる部位が同じ', () => {
  for (const back of [0, 1, 2, 3, 5, 8]) {
    const now = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - back, 18);
    const workouts = sampleLog().filter(w => new Date(w.date) < new Date(now.getFullYear(), now.getMonth(), now.getDate()));
    const m = coachMessage({ workouts, partsByName: PARTS, recovery: muscleRecovery(workouts, PARTS, now), plateaus: [], weeklyGoal: 3, now });
    assert.ok(m.part, `${back}日前: ${text(m)}`);
    assert.equal(buildMenu(menuInput({ workouts, now })).part, m.part);
  }
});

test('変わったデータでも落ちない。渡す順番が変わっても同じ。断定・責める言い方をしない', () => {
  const p = { partsByName: ODD_PARTS, exercises: ODD_EXERCISES };
  const all = [];
  for (let d = -5; d < 200; d += 3) {
    const now = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + d, 0, 5);
    for (const weeklyGoal of [0, 1, 3, 7, NaN]) {
      const m = say({ ...p, workouts: oddLog(), now, weeklyGoal });
      assert.equal(badValue(m), null);
      assert.deepEqual(say({ ...p, workouts: shuffled(oddLog()), now, weeklyGoal }), m);
      all.push(m.eyebrow + m.headline);
    }
  }
  assert.doesNotMatch(all.join(), /回復しました|停滞|サボ|怠|べき|しなければ|科学|1RM/);
  assert.ok(new Set(all).size >= 5);
});

test('消した種目の横ばいは言わない', () => {
  const log = [pull(2), bench(4), legs(3)], plateaus = [plateau('ベンチプレス')];
  const listed = names => names.map(name => ({ id: name, name }));
  assert.equal(say({ workouts: log, plateaus, exercises: listed(['スミスインクラインプレス', 'ベンチプレス', 'ラットプルダウン', 'レッグプレス']) }).eyebrow, 'ベンチプレス: 3週間 65kg のまま');
  assert.doesNotMatch(say({ workouts: log, plateaus, exercises: listed(['スミスインクラインプレス', 'ラットプルダウン', 'レッグプレス']), partsByName: partsOf([...THREE, ...known('スミスインクラインプレス')]) }).eyebrow, /ベンチプレス/);
});
