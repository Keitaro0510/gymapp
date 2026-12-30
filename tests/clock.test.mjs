// 「今日」の見張り（src/clock.ts）。ホーム画面のアプリは閉じずに裏に残るので、日をまたいで開いたときに「今日」が昨日のままにならないようにする
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { checkDay, dayKey, dayStore, msUntilNextDay, watchDay } from '../src/clock.ts';

beforeEach(() => { checkDay(new Date(2026, 10, 5, 9, 0)); });

test('dayKey・msUntilNextDay: 端末の時刻で数える', () => {
  assert.equal(dayKey(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(dayKey(new Date(2026, 9, 31, 23, 59, 59)), '2026-10-31');
  assert.equal(msUntilNextDay(new Date(2026, 9, 31, 23, 59, 0)), 60_000);
});

test('checkDay: 同じ日のうちは同じ値のまま。日が変わったら、新しい日時になる', () => {
  const first = dayStore.get();
  assert.equal(checkDay(new Date(2026, 10, 5, 23, 59)), false);
  assert.equal(dayStore.get(), first, '同じ日のうちは、描き直させない');
  assert.equal(checkDay(new Date(2026, 10, 6, 0, 0)), true);
  assert.equal(dayKey(dayStore.get()), '2026-11-06');
});

test('checkDay: 端末の時計が前にもどっても、その日になる', () => {
  checkDay(new Date(2026, 10, 7));
  assert.equal(checkDay(new Date(2026, 10, 6)), true);
  assert.equal(dayKey(dayStore.get()), '2026-11-06');
});

test('watchDay: アプリに戻ってきたときと、0時に確かめる', () => {
  let now = new Date(2026, 10, 5, 22, 0);
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const win = new EventTarget();
  const timers = [];
  win.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  watchDay({ win, doc, now: () => now });
  assert.equal(timers[0].ms, 2 * 3600_000 + 1000, '0時を少し過ぎたころ');
  now = new Date(2026, 10, 6, 0, 0, 1);
  timers[0].fn();
  assert.equal(dayKey(dayStore.get()), '2026-11-06');
  assert.equal(timers.length, 2, '次の0時も見張る');

  now = new Date(2026, 10, 9, 7, 0);
  doc.visibilityState = 'hidden';
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(dayKey(dayStore.get()), '2026-11-06', '見えていない間は何もしない');
  doc.visibilityState = 'visible';
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(dayKey(dayStore.get()), '2026-11-09');
  now = new Date(2026, 10, 10, 7, 0);
  win.dispatchEvent(new Event('pageshow'));
  assert.equal(dayKey(dayStore.get()), '2026-11-10');
});
