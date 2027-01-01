// 部位を増やしたときに、入れ忘れやすい所。型の検査では出ない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_PARTS, MUSCLES } from '../src/muscles.ts';
import { STILL } from '../src/avatar/still/data.ts';
import { facing, muscleExercises, sheetMenu } from '../src/screens/today/view.ts';
import { bodySide } from '../src/screens/log/log-core.ts';
import { sideOf } from '../src/screens/recap/scenes.ts';
import { buildMenu } from '../src/coach/menu.ts';
import { coachMessage } from '../src/coach/message.ts';
import { mainParts, partOf, partStatuses } from '../src/coach/parts.ts';
import { detectPlateau } from '../src/coach/plateau.ts';
import { muscleRecovery } from '../src/coach/recovery.ts';
import { localReview, weekFacts } from '../src/coach/week-review.ts';
import { NOW, daysAgo, info, known, menuInput, partsOf, times } from './sample-log.mjs';

test('どの部位も、絵で広く見える向きから見せる（今日・記録・ふり返り）', () => {
  for (const { id } of MUSCLES) {
    const area = side => STILL[side].muscles[id]?.area ?? 0, wide = area('back') > area('front') ? 'back' : 'front';
    assert.deepEqual([facing([{ muscle: id }]), bodySide({ [id]: 1 }), sideOf(id)], [wide, wide, wide], id);
  }
});

test('ふり返りの終わりに、どの部位もともる', () => {
  const code = readFileSync(new URL('../src/screens/recap/replay.tsx', import.meta.url), 'utf8');
  const rise = /const RISE[^=]*= \[([\s\S]*?)\n\];/.exec(code)?.[1].match(/[a-z_]+/g);
  assert.deepEqual(rise?.sort(), MUSCLES.map(m => m.id).sort());
});

test('デッドリフトとルーマニアンは脊柱起立筋、肩のプレスはどれも肩の中部を、補助にふくむ', () => {
  for (const ex of ['デッドリフト', 'ルーマニアンデッドリフト']) assert.ok(DEFAULT_PARTS[ex].secondary.slice(0, 2).includes('erector'), `${ex}: フォームの題の下に名前が出るのは、2つ目まで`);
  assert.deepEqual(DEFAULT_PARTS['スミスショルダープレス'], DEFAULT_PARTS['ダンベルショルダープレス'], '同じ動き');
  assert.ok(DEFAULT_PARTS['オーバーヘッドプレス'].secondary.includes('delt_side'));
});

test('デッドリフトのあと脊柱起立筋が回復中でも、背中の日のすすめ方は変わらない', () => {
  const now = new Map(Object.entries(DEFAULT_PARTS));
  for (const ex of ['デッドリフト', 'ルーマニアンデッドリフト']) {
    const log = [{ date: new Date(NOW.getTime() - 25 * 3600e3).toISOString(), sets: times(10, ex, 100, 5) }, daysAgo(6, times(2, 'ラットプルダウン'))];
    const back = parts => partStatuses(log, parts, muscleRecovery(log, parts, NOW), NOW).find(p => p.id === 'back');
    const { primary, secondary } = now.get(ex), before = new Map([...now, [ex, { primary, secondary: secondary.filter(m => m !== 'erector') }]]);
    assert.equal(muscleRecovery(log, now, NOW).find(r => r.muscle === 'erector').hoursLeft, 47);
    assert.deepEqual(back(now), back(before), `${ex}: 週のセット数も、脊柱起立筋の分でふくらませない`);
    assert.equal(back(now).rested, true);
  }
});

// ---------- デッドリフトの主を、脊柱起立筋に変えた人 ----------

const DEAD = info('デッドリフト', 'erector', ['glutes', 'hamstrings', 'lats']), BACK_EXT = info('バックエクステンション', 'erector');
const TWO_WEEKS = [daysAgo(10, times(4, 'ラットプルダウン')), daysAgo(8, times(4, 'ベンチプレス')), daysAgo(6, times(4, 'レッグプレス'))];
const status = (log, parts, id = 'back') => partStatuses(log, parts, muscleRecovery(log, parts, NOW), NOW).find(p => p.id === id);

test('主が脊柱起立筋のデッドリフト: 回復中は、おまかせにも背中のメニューにも入らない。休めたら入る', () => {
  const exercises = [...known('ベンチプレス', 'ラットプルダウン', 'シーテッドロウ', 'レッグプレス', 'ダンベルカール'), DEAD];
  const names = (days, target) => buildMenu(menuInput({ exercises, target, minutes: 90, workouts: [daysAgo(days, times(3, 'デッドリフト', 100, 5)), ...TWO_WEEKS] })).items.map(i => i.ex);
  for (const target of ['auto', 'back']) {
    assert.ok(!names(1, target).includes('デッドリフト'), `${target}: あと48時間`);
    assert.ok(names(1, 'back').includes('ラットプルダウン'));
  }
  assert.ok(names(4, 'back').includes('デッドリフト'));
});

test('主が脊柱起立筋のデッドリフトの日は「背中をやった日」。バックエクステンションだけの日は、数えない', () => {
  const parts = partsOf([...known('ベンチプレス', 'ラットプルダウン', 'レッグプレス'), DEAD, BACK_EXT]);
  assert.equal(status([daysAgo(3, times(3, 'デッドリフト', 100, 5)), ...TWO_WEEKS], parts).days, 3);
  assert.equal(status([daysAgo(3, times(3, 'バックエクステンション', 0, 15)), ...TWO_WEEKS], parts).days, 10);
  const morning = partsOf([...known('ラットプルダウン', 'ベンチプレス', 'レッグプレス'), info('グッドモーニング', 'erector', ['glutes', 'hamstrings'])]);
  assert.equal(status([daysAgo(3, times(3, 'グッドモーニング', 40, 10)), ...TWO_WEEKS], morning).days, 10, '脚の日に足しても、背中のおすすめを遅らせない');
  // 週の講評が、「多かったのは背中」と「背中があいている」を一緒に言わない
  const sunday = new Date(2026, 11, 27, 21, 30), log = [daysAgo(1, times(5, 'デッドリフト', 100, 5), { now: sunday }), daysAgo(9, times(4, 'ラットプルダウン'), { now: sunday }), daysAgo(8, times(4, 'ベンチプレス'), { now: sunday })];
  assert.equal(weekFacts({ workouts: log, partsByName: parts, weekStart: sunday, plateaus: [] }).gap.part, 'chest');
  assert.doesNotMatch(localReview(weekFacts({ workouts: log, partsByName: parts, weekStart: sunday, plateaus: [] }), 3), /背中が/);
});

test('背中の種目が、主が脊柱起立筋のデッドリフトだけの人にも、背中をすすめる。回復中なら待つ', () => {
  const exercises = [...known('ベンチプレス', 'バーベルスクワット'), DEAD], parts = partsOf(exercises);
  assert.deepEqual([...mainParts(exercises.map(e => e.name), parts)].sort(), ['back', 'chest', 'legs']);
  assert.deepEqual([...mainParts(['ベンチプレス', 'バックエクステンション'], partsOf([...known('ベンチプレス'), BACK_EXT]))], ['chest'], '小さい種目しかない部位は、すすめない');
  const log = days => [daysAgo(days, times(3, 'デッドリフト', 100, 5)), daysAgo(1, times(4, 'ベンチプレス')), daysAgo(1, times(4, 'バーベルスクワット'))];
  const message = days => coachMessage({ workouts: log(days), partsByName: parts, recovery: muscleRecovery(log(days), parts, NOW), plateaus: [], weeklyGoal: 3, now: NOW, exercises });
  assert.equal(message(9).part, 'back');
  assert.equal(status(log(2), parts).rested, false, 'あと24時間');
  assert.equal(message(2).part, null, 'どこも回復中');
});

test('横ばいのとき、脊柱起立筋には「週10セット以上」とすすめない', () => {
  const parts = partsOf([BACK_EXT, DEAD]);
  for (const [ex, kg, reps] of [['バックエクステンション', 20, 12], ['デッドリフト', 100, 5]]) {
    const r = detectPlateau(Array.from({ length: 10 }, (_, i) => daysAgo(1 + i * 7, times(3, ex, kg, reps))), ex, NOW, parts);
    assert.equal(r.status, 'plateau');
    assert.notEqual(r.reason, 'volume');
    assert.doesNotMatch(r.advice, /セット以上|セット足/);
  }
});

test('脊柱起立筋のシートの「メニューを組む」は、その筋肉を使う種目の部位で組み、その種目を必ず入れる', () => {
  const menu = (exercises, muscle = 'erector') => sheetMenu(muscle, muscleExercises([], exercises, partsOf(exercises), muscle), partsOf(exercises));
  const usual = known('ラットプルダウン', 'デッドリフト', 'レッグプレス', 'ダンベルカール');
  assert.deepEqual(menu(usual), { part: 'legs', with: 'デッドリフト' }, '標準のデッドリフトは、主が臀部');
  assert.deepEqual(menu([...usual, BACK_EXT]), { part: 'back', with: 'バックエクステンション' }, '主の種目があれば、背中');
  assert.equal(menu(known('ラットプルダウン')), null, '使う種目が1つもなければ、組んでも入らないので、ボタンを出さない');
  for (const { id } of MUSCLES) if (id !== 'erector') assert.deepEqual(menu(usual, id), { part: partOf(id) }, `${id}: ほかの部位は、今までどおり`);
});

test('必ず入れる種目: どの時間でも先頭に入り、残りはいつもどおり。外した・別の部位を選んだら入らない', () => {
  const exercises = known('デッドリフト', 'バーベルスクワット', 'レッグプレス', 'レッグカール', 'カーフレイズ', 'ラットプルダウン', 'ベンチプレス', 'ダンベルカール');
  const often = ['バーベルスクワット', 'レッグプレス', 'レッグカール'], log = [3, 10, 17, 24].map(d => daysAgo(d, often.flatMap(ex => times(3, ex)))).concat(daysAgo(40, times(3, 'デッドリフト', 100, 5)));
  const build = rest => buildMenu(menuInput({ exercises, workouts: log, target: 'legs', ...rest })), names = m => m.items.map(i => i.ex);
  for (const minutes of [30, 45, 60, 90]) {
    const usual = build({ minutes }), menu = build({ minutes, with: 'デッドリフト' });
    assert.ok(!names(usual).includes('デッドリフト'), `${minutes}分: いつもの組み方では入らない`);
    assert.equal(names(menu)[0], 'デッドリフト'); assert.ok(menu.items[0].sets >= 2);
    assert.equal(names(menu)[1], names(usual)[0], `${minutes}分: 次からは、いつもの順`);
    assert.equal(new Set(names(menu)).size, menu.items.length); assert.ok(menu.estMinutes <= minutes, `${minutes}分: ${menu.estMinutes}`);
    assert.deepEqual(build({ minutes, with: 'デッドリフト', exclude: ['デッドリフト'] }), usual, '外したら、いつもの組み方');
    assert.deepEqual(build({ minutes, with: 'デッドリフト', target: 'chest' }), build({ minutes, target: 'chest' }), 'ほかの部位には入れない');
  }
});
