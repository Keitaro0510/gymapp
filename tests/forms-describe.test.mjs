// 読み上げ用の、姿勢の言葉（src/forms/describe.ts）
import test from 'node:test';
import assert from 'node:assert/strict';
import { describeMove } from '../src/forms/describe.ts';
import { loadMove } from '../src/forms/index.ts';
import { legPress, pecDeck } from '../src/forms/machines.ts';
import { aside, armsDown, feet, lieOnFloor, mix, stand } from '../src/forms/motion.ts';

const words = async id => describeMove((await loadMove(id)).at);

test('姿勢の言葉: 始めと終わりで、大きく変わる所だけを言う', async () => {
  assert.equal(await words('squat'), '始めは、股関節を伸ばす・膝を伸ばす。終わりは、股関節を深く曲げる・膝を深く曲げる');
  assert.equal(await words('bench-press'), '始めは、腕を前に出す・肘を伸ばす。終わりは、肘を後ろへ引く・肘を深く曲げる');
  assert.equal(await words('bent-over-row'), '始めは、腕を下ろす・肘を伸ばす。終わりは、肘を後ろへ引く・肘を深く曲げる');
  assert.equal(await words('one-arm-dumbbell-row'), '始めは、腕を下ろす・肘を伸ばす。終わりは、肘を後ろへ引く・肘を曲げる');
  assert.equal(await words('dumbbell-curl'), '始めは、肘を伸ばす。終わりは、肘を深く曲げる');
  assert.equal(describeMove(pecDeck().at), '始めは、腕を横に広げる。終わりは、腕を前に出す');
  assert.equal(describeMove(legPress().at), '始めは、股関節を曲げる・膝を伸ばす。終わりは、股関節を深く曲げる・膝を曲げる');
});

test('姿勢の言葉: 引く種目の終わりは、肘を後ろへ引く（肘がわきに近くても）', async () => {
  for (const id of ['seated-row', 'standing-cable-row', 'bent-over-row', 'one-arm-dumbbell-row']) assert.match(await words(id), /終わりは、肘を後ろへ引く/, id);
});

test('姿勢の言葉: 体を倒して腕を垂らしているだけなら、腕を上げたとは言わない', async () => {
  for (const id of ['deadlift', 'romanian-deadlift']) assert.doesNotMatch(await words(id), /腕/, id);
});

test('姿勢の言葉: かかとは、ほかが動かない種目だけ。背中・腕・動かない種目', async () => {
  const calf = u => stand({ y: 0.12, bend: 5, heel: mix(-14, 40, u) }), floor = { ...lieOnFloor(), legs: feet({ width: 0.3, z: 0.44 }) };
  assert.equal(describeMove(u => ({ ...calf(u), arms: armsDown() })), '始めは、かかとを下ろす。終わりは、かかとを上げる');
  assert.equal(await words('calf-raise'), '始めは、かかとを下ろす。終わりは、かかとを上げる'); // 棒に添えた手の肘が大きく曲がると、肘のことだけになる
  assert.equal(describeMove(u => ({ ...floor, spine: mix(0, 50, u), arms: armsDown() })), '始めは、背中を伸ばす。終わりは、背中を丸める');
  assert.equal(describeMove(u => ({ ...stand(), arms: { upper: aside(mix(10, 88, u)), bend: 16, toward: [0, 0, 1], turn: 90 } })), '始めは、腕を下ろす。終わりは、腕を横に広げる');
  assert.equal(describeMove(() => ({ ...stand(), arms: armsDown() })), '');
});
