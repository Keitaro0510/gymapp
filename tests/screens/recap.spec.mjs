// 月・年のふり返り: 入口・めくる動き・場面ごとの数字・早送り・記録が少ないとき
import { FakeSupabase, fakeSession } from '../../src/dev/fake-supabase.ts';
import { makeFixture } from '../../src/dev/fixture.ts';
import { closing, makeStory, pace, paceBack, replayMs, replaySide, weekHeights, yearEndRecap } from '../../src/screens/recap/scenes.ts';
import { drag, expect, expectTidy, NOW, open, test } from './app.mjs';

const stage = page => page.locator('.recap-stage');
const scene = page => page.locator('.recap-scene[data-on]');
const dots = page => page.locator('.recap-dots');
const next = page => page.getByRole('button', { name: '次へ' }).click();
/** 右から入り終わるまで待つ。途中のなぞりは、下の画面に当たる */
const arrived = page => expect.poll(() => page.locator('.page.recap').evaluate(el => el.getBoundingClientRect().x)).toBe(0);
const openMonth = async page => { await open(page, { tab: 'calendar' }); await page.getByRole('button', { name: /11月のふり返り/ }).click(); await expect(scene(page)).toHaveAttribute('aria-label', '11月のふり返り'); await arrived(page); };
/** 動き終わってからの場所。めくっている途中に測ると、もうそこにない所を触ってしまう */
const settled = async locator => {
  let last = null;
  await expect.poll(async () => { const box = await locator.boundingBox(), same = JSON.stringify(box) === JSON.stringify(last); last = box; return same; }, { intervals: [120] }).toBe(true);
  return last;
};
const expectNoJunk = async page => expect(await stage(page).innerText()).not.toMatch(/NaN|Infinity|undefined|null|\[object/);

/** 別の日に開く。端末の時計・偽のサーバー・ログインの期限をそろえる */
async function at(page, iso) {
  const now = Date.parse(iso);
  await page.clock.setFixedTime(now);
  await page.addInitScript(s => { if (location.protocol === 'http:') localStorage.setItem('money-app-auth', s); }, JSON.stringify(fakeSession(Math.floor(now / 1000) + 3600)));
}

test('月のふり返り: 最後までめくると、早送りが流れて、全身がともる。とじるとカレンダーにもどる', async ({ page }) => {
  test.setTimeout(60_000);
  await openMonth(page);
  await expect(scene(page)).toContainText('11月1日から今日まで');
  await expectTidy(page);

  await next(page);
  await expect(scene(page)).toHaveAttribute('aria-label', 'トレーニングした日数');
  await expect(scene(page).locator('.recap-hero b')).toHaveText('5', { timeout: 8000 });
  await expect(scene(page)).toContainText('先月の同じころまでと同じ日数');
  await expectTidy(page);

  await next(page);
  await expect(scene(page)).toHaveAttribute('aria-label', '合計の重さ');
  await expect(scene(page).locator('.recap-hero b')).toHaveText(/^\d+\.\d$/);
  await expect(scene(page)).toContainText(/お風呂（200L）[\d,.]+杯分の水と同じ重さ/);
  await expectTidy(page);

  await next(page);
  await expect(scene(page)).toHaveAttribute('aria-label', '伸びた種目');
  await expect(scene(page)).toContainText('いちばん伸びた種目');
  const name = await scene(page).locator('h2').textContent();
  await scene(page).getByRole('button', { name: 'ほかの種目も見る' }).click();
  await expect(scene(page)).toContainText('伸びた種目の2番目');
  await expect(scene(page).locator('h2')).not.toHaveText(name);
  await expectTidy(page);

  await next(page);
  await expect(scene(page)).toHaveAttribute('aria-label', 'よく鍛えた部位');
  await expect(scene(page)).toContainText('いちばん鍛えた部位');
  await expectTidy(page);

  await next(page);
  await expect(scene(page)).toHaveAttribute('aria-label', '記録の初日から今日まで');
  await expect(scene(page)).toContainText('7月24日、最初の記録');
  await expect(page.getByRole('button', { name: 'もう一度' })).toBeVisible({ timeout: 20_000 });
  await expect(scene(page).locator('.replay-sums')).toHaveText(/^45日1\d\d\.\dt$/);
  await expect(scene(page)).toContainText('続きは、これから。');
  await expect(stage(page).getByRole('img', { name: /^体の図。/ })).toHaveAttribute('aria-label', /胸 \d+%/, { timeout: 5000 });
  await expectTidy(page);
  await expectNoJunk(page);
  await page.getByRole('button', { name: 'とじる' }).click();
  await expect(stage(page)).toHaveCount(0);
  await expect(page.locator('.cal-grid[data-on]')).toBeVisible();
});

test('指でめくれる。端では止まり、画面の右を押しても進み、「戻る」で閉じる', async ({ page }) => {
  await openMonth(page);
  // 中の体と水は、場面より大きい。中のボタンを画面に寄せるとき、場面のほうが送られて、ずれたまま残らない
  await page.getByRole('button', { name: '次へ' }).evaluate(el => el.scrollIntoView({ block: 'start', inline: 'start' }));
  expect(await stage(page).evaluate(el => [el.scrollLeft, el.scrollTop])).toEqual([0, 0]);
  await drag(page, [[300, 500], [90, 506]]);
  await expect(dots(page)).toContainText('6枚のうち2枚目');
  await drag(page, [[90, 500], [300, 506]]);
  await expect(dots(page)).toContainText('6枚のうち1枚目');
  await drag(page, [[90, 500], [300, 506]]);
  await expect(dots(page)).toContainText('6枚のうち1枚目');
  await page.touchscreen.tap(330, 300);
  await expect(dots(page)).toContainText('6枚のうち2枚目');
  await page.touchscreen.tap(40, 400);
  await expect(dots(page)).toContainText('6枚のうち1枚目');
  await expect(page.locator('[data-busy]')).toHaveCount(1); // 見ている間は、新しい版に勝手に切り替えない
  await page.goBack();
  await expect(stage(page)).toHaveCount(0);
  await expect(page.locator('.cal-grid[data-on]')).toBeVisible();
});

test('画面の右を速く続けて押すと、押した数だけ進む（二度押しの見張りに止められない）', async ({ page }) => {
  await openMonth(page);
  await arrived(page);
  await page.clock.pauseAt(NOW + 60_000); // 時計を止めて押すので、遅い機械でも、続けて押したことになる
  for (let i = 0; i < 3; i++) { await page.mouse.click(300, 420); await page.clock.runFor(150); }
  await page.clock.resume();
  await expect(scene(page)).toHaveAttribute('aria-label', '伸びた種目');
});

test('早送りの波形をなぞると、その週の体になる。ページはめくれない', async ({ page }) => {
  await openMonth(page);
  for (let i = 0; i < 5; i++) { await next(page); await expect(dots(page)).toContainText(`6枚のうち${i + 2}枚目`); }
  const wave = page.getByRole('slider', { name: '週' }), box = await settled(wave), y = box.y + box.height / 2;
  await drag(page, [[box.x + 8, y], [box.x + box.width * .5, y]], { hold: 200 });
  await expect(dots(page)).toContainText('6枚のうち6枚目');
  const last = Number(await wave.getAttribute('aria-valuemax'));
  expect(Number(await wave.getAttribute('aria-valuenow'))).toBeGreaterThan(last * .3);
  await expect(wave).toHaveAttribute('aria-valuetext', /\d+月\d+日の週、\d+日目まで/);
  await expect(page.getByRole('button', { name: 'もう一度' })).toBeVisible({ timeout: 15_000 }); // 離すと、続きが進む
  // 終わったあとになぞっても、ボタンは残る
  const after = await settled(wave); // ボタンが出ると、波形は少し上がる
  await drag(page, [[after.x + after.width * .3, after.y + 30], [after.x + after.width * .4, after.y + 30]]);
  await expect(page.getByRole('button', { name: 'もう一度' })).toBeVisible();
  await expect(dots(page)).toContainText('6枚のうち6枚目');
  await page.getByRole('button', { name: 'もう一度' }).click();
  await expect(scene(page)).toContainText('最初の記録');
});

test('早送りへめくると、下の段は、体といっしょに入ってくる（遠くから、遅れて飛んでこない）', async ({ page }) => {
  await openMonth(page);
  for (let i = 0; i < 4; i++) { await next(page); await expect(dots(page)).toContainText(`6枚のうち${i + 2}枚目`); }
  const seen = await page.evaluate(() => new Promise(done => {
    const scene = document.querySelector('.recap-scene.replay'), foot = scene.querySelector('.replay-foot'), width = innerWidth, out = [], until = performance.now() + 2500;
    const look = () => {
      if (scene.style.visibility === 'visible') out.push({ d: Number(scene.style.getPropertyValue('--d')), x: foot.getBoundingClientRect().left / width });
      if (performance.now() < until) requestAnimationFrame(look); else done(out);
    };
    look();
    document.querySelector('.recap-next').click();
  }));
  expect(seen.length).toBeGreaterThan(2);
  const rest = seen.at(-1);
  expect(rest.d).toBeCloseTo(0, 2);
  for (const { d, x } of seen) expect(Math.abs(x - rest.x - d * .62), `めくりの残り ${d} のとき、右に ${x - rest.x}`).toBeLessThan(.02);
});

test('早送りの途中で同期が終わっても、最初にもどらない', async ({ page }) => {
  await openMonth(page);
  for (let i = 0; i < 5; i++) { await next(page); await expect(dots(page)).toContainText(`6枚のうち${i + 2}枚目`); }
  const wave = page.getByRole('slider', { name: '週' });
  await expect.poll(async () => Number(await wave.getAttribute('aria-valuenow'))).toBeGreaterThan(2);
  await wave.evaluate(el => {
    window.weeks = [Number(el.getAttribute('aria-valuenow'))];
    new MutationObserver(() => window.weeks.push(Number(el.getAttribute('aria-valuenow')))).observe(el, { attributeFilter: ['aria-valuenow'] });
  });
  const synced = page.waitForResponse(r => r.url().includes('/rest/v1/gym_sets'));
  await page.evaluate(() => { window.dispatchEvent(new Event('online')); }); // 電波がもどると、サーバーから読み直す
  await synced;
  await expect(page.getByRole('button', { name: 'もう一度' })).toBeVisible({ timeout: 15_000 });
  const weeks = await page.evaluate(() => window.weeks);
  expect(weeks, '週は、進むだけ').toEqual([...weeks].sort((a, b) => a - b));
});

test('体の部位を押すと、その部位の割合になる', async ({ page }) => {
  await openMonth(page);
  for (let i = 0; i < 4; i++) { await next(page); await expect(dots(page)).toContainText(`6枚のうち${i + 2}枚目`); }
  await expect(scene(page)).toContainText('いちばん鍛えた部位');
  await expect(scene(page).locator('.recap-leader')).toBeAttached();
  await page.waitForTimeout(900);
  await expect(scene(page).locator('h2')).toHaveText('大腿四頭筋'); // 分析の「割合」と同じ、重さ×回数での1番
  await page.touchscreen.tap(164, 211); // 前を向いた体の、胸
  await expect(scene(page).locator('h2')).toHaveText(/胸/);
  await expect(scene(page)).toContainText(/\d+番目に鍛えた部位/);
  await expect(scene(page).locator('.recap-leader circle')).toBeVisible(); // 名前から、押した部位へ線が引かれる
  await expect(dots(page)).toContainText('6枚のうち5枚目'); // 押しても、めくれない
  await page.touchscreen.tap(40, 200); // 体の外の左は、前の場面へ
  await expect(dots(page)).toContainText('6枚のうち4枚目');
});

test('月の画面から、年のふり返りも開ける。記録のない月には、入口がない', async ({ page, server }) => {
  const t = server.tables, gone = t.gym_workouts.filter(w => w.date.startsWith('2026-09')).map(w => w.id);
  t.gym_workouts = t.gym_workouts.filter(w => !gone.includes(w.id));
  t.gym_sets = t.gym_sets.filter(s => !gone.includes(s.workout_id));
  await open(page, { tab: 'calendar' });
  await expect(page.getByRole('button', { name: /ふり返り/ })).toHaveText([/^11月のふり返り5日/, /^2026年のふり返り/]);
  await page.getByRole('button', { name: '前の月' }).click();
  await page.getByRole('button', { name: '前の月' }).click();
  await expect(page.getByText('9月の記録はありません')).toBeVisible();
  await expect(page.getByRole('button', { name: /ふり返り/ })).toHaveText([/^2026年のふり返り/]);
  await page.getByRole('button', { name: /2026年のふり返り/ }).click();
  await expect(scene(page)).toContainText('7月24日から今日まで');
});

const newYear = test.extend({ server: async ({}, use) => { const now = Date.parse('2026-12-31T19:30:00+09:00'); await use(new FakeSupabase(makeFixture(new Date(now)), () => now)); } });

newYear('大晦日: 表のすぐ下から、年のふり返りを開ける。終わりは、次の年へ', async ({ page }) => {
  newYear.setTimeout(60_000);
  await at(page, '2026-12-31T19:30:00+09:00');
  await open(page, { tab: 'calendar' });
  const door = page.getByRole('button', { name: /2026年のふり返り/ });
  expect(await door.evaluate(el => { const box = el.getBoundingClientRect(); return [Math.round(box.width), innerWidth - Math.round(box.right)]; })).toEqual([await page.evaluate(() => innerWidth), 0]); // 帯は、画面の幅いっぱい
  await expect(door).toHaveCount(1);
  await expect(door).toBeInViewport({ ratio: .99 });
  await door.click();
  await expect(scene(page)).toContainText('9月11日から今日まで');
  await expectTidy(page);
  for (let i = 0; i < 5; i++) { await next(page); await expect(dots(page)).toContainText(`6枚のうち${i + 2}枚目`); }
  await expect(scene(page)).toContainText('2027年も、この続きから。', { timeout: 25_000 });
  await expect(page.locator('.recap-roll .in')).toHaveText('2027');
  await expectTidy(page);
});

newYear('年が明けても、1月の間は、前の年のふり返りを開ける', async ({ page }) => {
  await at(page, '2027-01-03T10:00:00+09:00');
  await open(page, { tab: 'calendar' });
  await expect(page.locator('.cal-titles > :not([aria-hidden="true"])')).toHaveText('1月2027年');
  await expect(page.getByRole('button', { name: /ふり返り/ })).toHaveText([/^2026年のふり返り45日/]);
  await page.getByRole('button', { name: /2026年のふり返り/ }).click();
  await expect(scene(page)).toContainText('9月11日から12月31日まで');
});

test.describe('動きを減らす設定', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('数字は初めから最後の数で、早送りは流れず、終わりの姿が出る', async ({ page }) => {
    await openMonth(page);
    await next(page);
    await expect(scene(page).locator('.recap-hero b')).toHaveText('5', { timeout: 500 });
    for (let i = 0; i < 4; i++) { await next(page); await expect(dots(page)).toContainText(`6枚のうち${i + 3}枚目`); }
    await expect(page.getByRole('button', { name: 'とじる' })).toBeVisible();
    await expect(scene(page).locator('.replay-sums')).toContainText('45日');
    const wave = page.getByRole('slider', { name: '週' });
    await wave.press('ArrowLeft');
    await wave.press('ArrowLeft');
    await expect(wave).toHaveAttribute('aria-valuenow', String(Number(await wave.getAttribute('aria-valuemax')) - 1));
  });
});

// ---------- 筋書き（画面なし） ----------
const now = new Date(NOW), none = new Map();
const w = (date, sets) => ({ id: date, date: new Date(date).toISOString(), note: '', durationSec: null, sets: sets.map(([ex, kg, reps]) => ({ ex, kg, reps, rpe: '', note: '' })) });
const text = story => JSON.stringify(story);

test('記録がない期間・読めない日付では、筋書きを作らない', () => {
  expect(makeStory([], none, 'year', '2026-01-01', now)).toBeNull();
  expect(makeStory([w('2026-11-01T10:00:00+09:00', [['a', 10, 10]])], none, 'month', '2026-10-01', now)).toBeNull();
  expect(makeStory([w('2026-11-01T10:00:00+09:00', [['a', 10, 10]])], none, 'month', 'こわれた文字', now)).toBeNull();
});

test('記録が1回だけ・部位なしでも、数字がこわれない', () => {
  const story = makeStory([w('2026-11-10T19:00:00+09:00', [['なぞの種目', 20, 10], ['なぞの種目', 20, 8]])], none, 'month', '2026-11-01', now);
  expect(story.scenes).toEqual(['cover', 'days', 'weight', 'most', 'replay']);
  expect(story.weight).toEqual({ number: 360, decimals: 0, unit: 'kg', notes: ['お風呂（200L）1.8杯分の水と同じ重さ', '2セット、18レップ'] });
  expect(story.daysNotes).toEqual([]);
  expect(story.replay.frames).toHaveLength(1);
  expect(text(story)).not.toMatch(/NaN|undefined/);
  expect(Object.values(story.weight)).not.toContain(null);
});

test('自重だけなら、重さの代わりに回数。セットのない記録でも作れる', () => {
  const parts = new Map([['懸垂', { primary: 'lats', secondary: ['biceps'] }]]);
  const body = makeStory([w('2026-11-10T19:00:00+09:00', [['懸垂', 0, 8], ['懸垂', 0, 6]])], parts, 'month', '2026-11-01', now);
  expect(body.scenes).toEqual(['cover', 'days', 'reps', 'most', 'muscle', 'replay']);
  expect(body.recap.reps).toBe(14);
  expect(body.most).toMatchObject({ name: '懸垂', sets: 2, side: 'back' });
  expect(body.muscles.map(m => m.percent).reduce((a, b) => a + b)).toBeGreaterThan(98);
  expect(body.muscleLevels).toEqual({ lats: 1, biceps: .5 });
  const empty = makeStory([w('2026-11-10T19:00:00+09:00', [])], parts, 'month', '2026-11-01', now);
  expect(empty.scenes).toEqual(['cover', 'days', 'replay']);
  expect(empty.replay.week).toEqual([.5]);
});

test('早送り: 休んだ週は低く、長さは13秒まで、向きは前で始まって前で終わる', () => {
  const frame = (days, volume) => ({ date: now, levels: {}, days, volume });
  expect(weekHeights([frame(1, 100), frame(1, 100), frame(3, 300)])).toEqual([expect.closeTo(.574, 2), 0, 1]);
  expect(replayMs(1)).toBeGreaterThanOrEqual(2400);
  expect(replayMs(500)).toBe(13000);
  for (const weeks of [1, 17, 60, 300]) { expect(replaySide(0, replayMs(weeks))).toBe('front'); expect(replaySide(.999, replayMs(weeks))).toBe('front'); }
  for (const p of [0, .2, .5, .9, 1]) expect(pace(paceBack(p))).toBeCloseTo(p, 3);
});

test('しめくくりの言葉と、年末年始の判定', () => {
  const story = (period, y, m) => ({ period, recap: { start: new Date(y, m, 1) } });
  expect(closing(story('year', 2026, 0), new Date(2026, 11, 31)).text).toBe('2027年も、この続きから。');
  expect(closing(story('month', 2026, 11), new Date(2026, 11, 31))).toMatchObject({ text: '1月も、この続きから。', next: { text: '1', unit: '月', year: 2027 } });
  expect(closing(story('month', 2026, 7), new Date(2026, 11, 31))).toEqual({ text: '続きは、これから。', next: null });
  const list = [w('2026-08-14T10:00:00+09:00', [['a', 10, 10]])];
  expect(yearEndRecap(list, new Date(2026, 11, 14))).toBeNull();
  expect(yearEndRecap(list, new Date(2026, 11, 15))).toEqual(new Date(2026, 0, 1));
  expect(yearEndRecap(list, new Date(2027, 0, 31))).toEqual(new Date(2026, 0, 1));
  expect(yearEndRecap(list, new Date(2027, 1, 1))).toBeNull();
  expect(yearEndRecap(list, new Date(2027, 11, 20))).toBeNull(); // その年の記録がない
});
