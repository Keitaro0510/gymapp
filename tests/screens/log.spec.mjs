// 記録の画面。いちばん大事な画面なので、記録を失わないこと・保存の中身が前の版と同じことを、まず確かめる
import { test, expect, open, drag, expectTidy, goTab, stored, FAKE_USER, NOW } from './app.mjs';

test.describe.configure({ timeout: 60_000 }); // 押す回数の多いテストがある（ほかの作業と同時に動かすと、30秒では足りないことがある）

const DRAFT = `gym:${FAKE_USER.id}:draft`;
/** 端末に残っている、入力中の記録 */
const draftOf = page => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), DRAFT);

const button = (page, name) => page.getByRole('button', { name }).first();
const press = (page, name) => button(page, name).click();
/** ボタンが入れ替わった直後（0.5秒）は、二度押しを受けないので、少し待つ */
const settle = page => page.waitForTimeout(650);
const record = async page => { await press(page, 'セットを記録'); await settle(page); };
const skip = async page => { await press(page, 'とばす'); await settle(page); };
const pick = (page, name) => page.locator('.log-pick').filter({ hasText: name }).first().click();
/** 記録したセットの行（50kg × 8 など） */
const rows = page => page.locator('button.log-set b').allTextContents();
const save = async page => { await press(page, /^終える/); await press(page, '保存する'); };
/** 数字を押して、数字のキーで入れる */
async function type(page, label, value) {
  await page.getByRole('group', { name: label, exact: true }).last().getByRole('button', { name: /押すと数字を入力/ }).click();
  const sheet = page.getByRole('dialog').last();
  for (const key of String(value)) await sheet.getByRole('button', { name: key === '.' ? '小数点' : key, exact: true }).click();
  await sheet.getByRole('button', { name: '決定' }).click();
  await expect(page.locator('.pad')).toHaveCount(0);
}
const item = (ex, kg, reps, sets, more = {}) => ({ ex, sets, kg, reps, repsHi: 12, restSec: 90, reason: '前回より1回多く', change: 'same', seconds: 600, ...more });
const set = (id, ex, kg, reps, at, more = {}) => ({ id, ex, kg, reps, rpe: null, note: '', at, ...more });
/** 端末に、入力中の記録を置いてから開く */
async function openWith(page, draft, options = {}) {
  await page.addInitScript(([key, text]) => { if (location.protocol === 'http:' && !sessionStorage.getItem('seeded')) { localStorage.setItem(key, text); sessionStorage.setItem('seeded', '1'); } },
    [DRAFT, JSON.stringify({ v: 1, startedAt: null, sets: [], plan: [], ex: null, rest: null, ...draft })]);
  await open(page, options);
}

// ---------- 保存の中身 ----------

/** 届いた変更の列。ID は、出てきた順の名前に直す（作るたびに変わるため） */
const contents = server => {
  const names = new Map(server.tables.gym_exercises.map(r => [r.id, r.name]));
  const op = server.ops.at(-1), workout = op.changes.find(c => c.table === 'gym_workouts');
  return op.changes.map(({ table, action, id, row }) => ({
    table, action, ...row,
    ...(table === 'gym_sets' ? { workout_id: row.workout_id === workout.id ? 'このトレーニング' : row.workout_id, exercise_id: names.get(row.exercise_id) } : {}),
    ...(id ? {} : { id: 'なし' }),
  }));
};
const line = (exercise_id, kg, reps, rpe, note, position) => ({ table: 'gym_sets', action: 'insert', workout_id: 'このトレーニング', exercise_id, kg, reps, rpe, note, position });
const EXPECTED = [
  { table: 'gym_workouts', action: 'insert', performed_at: '2026-11-12T10:52:30.000Z', date: '2026-11-12', note: '', position: 45, duration_sec: 1350 },
  line('ベンチプレス', 62.5, 8, 8.5, '最後は補助あり', 0),
  line('懸垂', 2.5, 6, null, '', 1), // 途中で、別の種目をはさむ
  line('ベンチプレス', 60, 10, null, '', 2),
];
const minutes = (page, m) => page.clock.setFixedTime(NOW + m * 60e3);

test('保存の中身（種目・重さ・回数・RPE・メモ・所要時間・並び）: 前の版', async ({ page, server }) => {
  await page.goto('./old/');
  await expect(page.locator('#ex-sel option')).not.toHaveCount(0);
  const add = async (ex, kg, reps, rpe = '', note = '') => {
    await page.locator('#ex-sel').selectOption(ex);
    for (const [id, v] of [['kg', kg], ['reps', reps], ['rpe', rpe], ['note', note]]) await page.locator(`#w-${id}`).fill(String(v));
    await page.locator('[data-action="add-set"]').click();
  };
  await add('ベンチプレス', 62.5, 8, 8.5, ' 最後は補助あり ');
  await minutes(page, 4);
  await add('懸垂', 2.5, 6);
  await minutes(page, 9);
  await add('ベンチプレス', 60, 10);
  await minutes(page, 22.5);
  await page.locator('[data-action="save-workout"]').click();
  await expect.poll(() => server.ops.length).toBe(1);
  expect(contents(server)).toEqual(EXPECTED);
});

test('保存の中身（種目・重さ・回数・RPE・メモ・所要時間・並び）: 新しい版も、前の版と同じ', async ({ page, server }) => {
  await open(page, { tab: 'log' });
  await pick(page, 'ベンチプレス');
  await type(page, '重さ', 62.5);
  await type(page, '回数', 8);
  await record(page);
  await press(page, /^1セット目/);
  await press(page, 'きつさ 8.5、あと1〜2回できた');
  await page.getByLabel('メモ', { exact: true }).fill(' 最後は補助あり ');
  await press(page, '決定');
  await minutes(page, 4);
  await press(page, /押すと種目を替える/);
  await pick(page, '懸垂');
  await type(page, '重さ', 2.5);
  await type(page, '回数', 6);
  await record(page);
  await minutes(page, 9);
  await press(page, /押すと種目を替える/);
  await pick(page, 'ベンチプレス');
  await type(page, '重さ', 60);
  await type(page, '回数', 10);
  await record(page);
  await minutes(page, 22.5);
  await save(page);
  await expect(page.getByText('保存しました')).toBeVisible();
  await expect.poll(() => server.ops.length).toBe(1);
  expect(contents(server)).toEqual(EXPECTED);
  expect(await draftOf(page)).toBeNull();
});

// ---------- 記録する ----------

test('前と同じ重さなら、1回押すだけで記録できる。± で変えられて、次のセットは、その値から', async ({ page }) => {
  await open(page, { tab: 'log' });
  await expectTidy(page);
  await pick(page, 'ラットプルダウン');
  await expect(page.locator('.log-prev')).toContainText('前回');
  const kg = Number(await page.getByRole('group', { name: '重さ' }).locator('b').textContent());
  await expectTidy(page);
  await record(page);
  await expect(page.locator('.log-rest')).toContainText('レスト');
  await expectTidy(page);
  await skip(page);
  await press(page, /^重さを .* 増やす/);
  await press(page, '回数を 1回 減らす');
  await record(page);
  const [first, second] = await rows(page);
  expect(first).toContain(`${kg}kg × `);
  expect(parseFloat(second)).toBeGreaterThan(kg);
  await expect(page.locator('.log-after')).toContainText(second);
});

test('続けて2回押しても、1セットだけ記録する', async ({ page }) => {
  await open(page, { tab: 'log' });
  await pick(page, 'ラットプルダウン');
  const box = await button(page, 'セットを記録').boundingBox();
  await page.touchscreen.tap(box.x + 60, box.y + 30);
  await page.touchscreen.tap(box.x + 60, box.y + 30);
  await page.waitForTimeout(700);
  expect(await rows(page)).toHaveLength(1);
  await expect(button(page, 'とばす')).toBeVisible(); // 休憩もとばしていない
});

test('計画どおりに記録する: 予定のセットが終わったら、次の種目をすすめる（勝手には変えない）', async ({ page, server }) => {
  await openWith(page, { plan: [item('ラットプルダウン', 45, 8, 3), item('シーテッドロウ', 45, 10, 1)], ex: 'ラットプルダウン' }, { tab: 'log' });
  await expect(page.locator('.log-set.now')).toContainText('1セット目いま（全3セット）');
  for (let i = 0; i < 3; i++) { if (i) await skip(page); await record(page); }
  expect(await rows(page)).toEqual(['45kg × 8', '45kg × 8', '45kg × 8']);
  await expect(page.locator('h1')).toHaveText('ラットプルダウン'); // まだ、この種目のまま
  await expectTidy(page);
  await press(page, 'もう1セット');
  await settle(page);
  await skip(page);
  await record(page);
  expect(await rows(page)).toHaveLength(4);
  await press(page, /^次の種目へ/);
  await expect(page.locator('h1')).toHaveText('シーテッドロウ');
  await settle(page);
  await skip(page);
  await record(page);
  await press(page, '記録を終える');
  await expect(page.getByRole('dialog')).toContainText('5セット・2種目');
  await expectTidy(page);
  await press(page, '保存する');
  await expect.poll(() => server.ops.length).toBe(1);
  expect(contents(server).slice(1).map(s => [s.exercise_id, s.kg, s.reps])).toEqual([...Array(4).fill(['ラットプルダウン', 45, 8]), ['シーテッドロウ', 45, 10]]);
});

test('メニューの途中で、別の種目をはさめる。外すこと・やめることも、元にもどすこともできる', async ({ page }) => {
  await openWith(page, { plan: [item('ラットプルダウン', 45, 8, 3), item('シーテッドロウ', 45, 10, 3)], ex: 'ラットプルダウン' }, { tab: 'log' });
  await page.locator('.log-next').click();
  await expectTidy(page);
  await press(page, 'シーテッドロウをメニューから外す');
  await expect(page.getByRole('dialog').getByText('シーテッドロウ')).toHaveCount(0);
  await press(page, '元にもどす');
  await expect(page.getByRole('dialog').getByText('シーテッドロウ', { exact: true })).toBeVisible();
  await press(page, 'ほかの種目をやる');
  await pick(page, '懸垂');
  await expect(page.locator('h1')).toHaveText('懸垂');
  await record(page);
  await page.locator('.log-next').click();
  await expect(page.getByRole('dialog')).toContainText('メニューの外');
  await press(page, 'メニューをやめて、自由に記録する');
  await expect(page.locator('.log-next')).toContainText('種目を選ぶ');
  expect(await rows(page)).toEqual(['自重 × 8']);
});

test('0kg: 自重の種目は「自重」と出て、そのまま記録できる。重さのある種目を 0kg で記録するときは、確かめる', async ({ page, server }) => {
  await open(page, { tab: 'log' });
  await pick(page, '懸垂');
  await expect(page.getByRole('group', { name: '重さ' })).toContainText('自重');
  await record(page);
  expect(await rows(page)).toEqual(['自重 × 8']);
  await press(page, /押すと種目を替える/);
  await pick(page, 'ケトルベルスイング');
  await skip(page);
  await type(page, '重さ', 0);
  await press(page, 'セットを記録');
  await expect(page.getByRole('alertdialog')).toContainText('0kg のまま記録しますか？');
  await expectTidy(page);
  await press(page, 'やめる');
  expect(await rows(page)).toEqual([]);
  await press(page, 'セットを記録');
  await press(page, '自重で記録');
  await expect.poll(() => rows(page)).toHaveLength(1);
  await settle(page);
  await save(page);
  await expect.poll(() => server.ops.length).toBe(1);
  expect(contents(server).slice(1).map(s => [s.exercise_id, s.kg])).toEqual([['懸垂', 0], ['ケトルベルスイング', 0]]);
});

test('直す・消す・元にもどす', async ({ page }) => {
  await open(page, { tab: 'log' });
  await pick(page, 'ラットプルダウン');
  await type(page, '重さ', 40);
  await type(page, '回数', 9);
  await record(page);
  await press(page, 'きつさ 8、あと2回できた');
  await expect(page.locator('button.log-set')).toContainText('きつさ 8');
  await press(page, 'きつさ 8、あと2回できた');
  await expect(page.locator('button.log-set')).not.toContainText('きつさ');
  await press(page, /^1セット目/);
  await expectTidy(page);
  await type(page, '重さ', 42.5);
  await press(page, '決定');
  expect(await rows(page)).toEqual(['42.5kg × 9']);
  await press(page, /^1セット目/);
  await press(page, '消す');
  expect(await rows(page)).toEqual([]);
  await expect(button(page, /^終える/)).toHaveCount(0); // 1つもなければ、終えるものもない
  await press(page, '元にもどす');
  expect(await rows(page)).toEqual(['42.5kg × 9']);
  expect((await draftOf(page)).sets).toHaveLength(1);
});

// ---------- 失わない ----------

test('読み込み直しても、記録の画面から続きを始められる。±で動かした途中の数字も、休憩も残る', async ({ page }) => {
  await open(page, { tab: 'log' });
  await pick(page, 'ラットプルダウン');
  await record(page);
  await press(page, /^次は 2セット目/);
  await settle(page);
  await type(page, '重さ', 41);
  const before = await rows(page);
  await page.reload();
  await expect(page.locator('.tabbar button[aria-current="page"]')).toHaveText('記録');
  await expect(page.locator('h1')).toHaveText('ラットプルダウン');
  expect(await rows(page)).toEqual(before);
  await expect(page.locator('.log-after')).toContainText('2セット目 41kg');
  await goTab(page, 'analysis');
  await goTab(page, 'log');
  await expect(page.locator('.log-after')).toContainText('2セット目 41kg');
});

test('圏外でも保存でき、つながったら送る', async ({ page, server, context }) => {
  await open(page, { tab: 'log' });
  await pick(page, 'ラットプルダウン');
  server.offline = true;
  await context.setOffline(true);
  await record(page);
  await save(page);
  await expect(page.getByText('この端末に保存しました。つながったら送ります')).toBeVisible();
  expect(await stored(page, 'outbox')).toHaveLength(1);
  await expect(page.locator('.log-pick').first()).toContainText('今日'); // 保存した記録が、次の「前回」になる
  server.offline = false;
  await context.setOffline(false);
  await expect.poll(() => server.ops.length).toBe(1);
  await expect.poll(async () => (await stored(page, 'outbox'))?.length ?? 0).toBe(0);
  expect(server.ops).toHaveLength(1); // 送るのは1回だけ
});

test('端末に保存できないときは、はっきり知らせる', async ({ page }) => {
  await open(page, { tab: 'log' });
  await pick(page, 'ラットプルダウン');
  await page.evaluate(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k.endsWith(':draft')) throw new DOMException('いっぱい', 'QuotaExceededError'); set.call(this, k, v); }; });
  await record(page);
  await expect(page.getByRole('alert')).toContainText('この端末に保存できていません');
  expect(await rows(page)).toHaveLength(1);
  await expectTidy(page);
});

test('捨てるのは、確かめてから。元にもどせる', async ({ page }) => {
  await open(page, { tab: 'log' });
  await pick(page, 'ラットプルダウン');
  await record(page);
  const before = await rows(page);
  await press(page, /^終える/);
  await press(page, 'この記録を捨てる');
  await page.getByRole('alertdialog').getByRole('button', { name: 'やめる' }).click();
  expect((await draftOf(page)).sets).toHaveLength(1);
  await press(page, 'この記録を捨てる');
  await page.getByRole('alertdialog').getByRole('button', { name: '捨てる' }).click();
  await expect(page.locator('h1')).toHaveText('記録');
  await press(page, '元にもどす');
  await expect.poll(() => rows(page)).toEqual(before);
});

test.describe('置き忘れた入力', () => {
  const then = NOW - 2 * 86400e3;
  const old = { startedAt: then, ex: 'ラットプルダウン', rest: { startedAt: then + 1800e3, endsAt: then + 1890e3 }, sets: [set('a', 'ラットプルダウン', 40, 10, then), set('b', 'シーテッドロウ', 45, 9, then + 1800e3)] };

  test('その日の記録として保存して、新しく始められる', async ({ page, server }) => {
    await openWith(page, old);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('11/10（2日前）の 2種目・2セット・30分');
    await expectTidy(page);
    await press(page, /11\/10 の記録として保存して、\s*新しく始める/);
    await expect.poll(() => server.ops.length).toBe(1);
    expect(contents(server)[0]).toMatchObject({ performed_at: '2026-11-10T11:00:00.000Z', date: '2026-11-10', duration_sec: 1800 });
    await expect(page.locator('h1')).toHaveText('記録');
  });

  test('続きから記録できる。選んだら、聞き直さない', async ({ page }) => {
    await openWith(page, old);
    await press(page, 'この続きを記録する');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await goTab(page, 'today');
    await goTab(page, 'log');
    await expect(page.locator('h1')).toHaveText('ラットプルダウン');
    await expect(page.locator('.log-rest')).not.toContainText('レスト'); // とっくに終わった休憩は、出さない
    await page.waitForTimeout(400);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

// ---------- 種目を選ぶ ----------

test('種目をさがす（ひらがなでも）・部位でしぼる・その場で足す', async ({ page, server }) => {
  await open(page, { tab: 'log' });
  const search = page.getByRole('searchbox', { name: '種目をさがす・足す' });
  await search.fill('べんち');
  await expect(page.locator('.log-pick .row-title')).toHaveText(['ベンチプレス']);
  await search.fill('');
  await page.getByRole('button', { name: '脚', exact: true }).click();
  await expect(page.locator('.log-pick').filter({ hasText: 'スクワット' }).first()).toBeVisible();
  await expect(page.locator('.log-pick').filter({ hasText: '懸垂' })).toHaveCount(0);
  await page.getByRole('button', { name: '脚', exact: true }).click();
  await search.fill('ケーブルローテーション');
  await expectTidy(page);
  await press(page, '「ケーブルローテーション」を新しい種目として足す');
  await expect(page.locator('h1')).toHaveText('ケーブルローテーション');
  await expect(page.locator('.log-prev')).toContainText('この種目の記録は、まだありません');
  await expect.poll(() => server.tables.gym_exercises.some(e => e.name === 'ケーブルローテーション' && !e.deleted_at)).toBe(true);
});

test('記録も種目もない人は、標準の種目から始められる', async ({ page, server }) => {
  for (const name of Object.keys(server.tables)) if (Array.isArray(server.tables[name])) server.tables[name] = [];
  await open(page, { tab: 'log' });
  await expect(page.getByText('最初の種目を選びましょう')).toBeVisible();
  await expectTidy(page);
  await press(page, 'ベンチプレスを足して選ぶ');
  await expect(page.locator('h1')).toHaveText('ベンチプレス');
  await type(page, '重さ', 30);
  await record(page);
  await save(page);
  await expect.poll(() => server.tables.gym_sets.length).toBe(1);
  expect(server.tables.gym_exercises[0]).toMatchObject({ name: 'ベンチプレス', primary_muscle: 'chest' });
});

test('自己ベスト: 出ている間も、下のボタンはそのまま押せる', async ({ page }) => {
  await open(page, { tab: 'log' });
  await pick(page, 'ラットプルダウン');
  await type(page, '重さ', 200);
  await press(page, 'セットを記録');
  await expect(page.locator('.log-record')).toContainText('最高重量 200kg');
  await settle(page);
  await press(page, 'とばす');
  await expect(page.locator('.log-record')).toHaveCount(0);
  await expect(button(page, 'セットを記録')).toBeVisible();
  await expect(page.locator('button.log-set .icon')).toHaveCount(1);
});

// ---------- レスト（時計を進める） ----------

test.describe('レスト', () => {
  test.use({ flowing: true });
  const clock = page => page.locator('.log-count b');

  test('残りは時刻の差で出る。＋30秒・終わり・終わってからの時間', async ({ page }) => {
    await openWith(page, { plan: [item('ラットプルダウン', 45, 8, 3)], ex: 'ラットプルダウン' }, { tab: 'log' });
    await press(page, 'レストの長さ 2:30');
    await expectTidy(page);
    await page.getByRole('button', { name: '1:30', exact: true }).click();
    await record(page);
    await expect(clock(page)).toHaveText(/^(90|8\d)$/);
    await page.clock.fastForward(60_000);
    await expect(clock(page)).toHaveText(/^2\d$/);
    await press(page, '+30秒');
    await expect(clock(page)).toHaveText(/^5\d$/);
    await expect(page.locator('[data-busy]')).toHaveCount(1); // 新しい版が来ても、勝手に読み込み直さない
    await page.clock.fastForward(60_000);
    await expect(page.getByText(/レスト終わり \+0:0\d/)).toBeVisible();
    await expect(button(page, 'セットを記録')).toBeVisible();
    await page.clock.fastForward(11 * 60_000);
    await expect(page.getByText(/レスト終わり/)).toHaveCount(0);
  });

  test('セットが増えても、「レスト終わり」が重さの数字に重ならない', async ({ page }) => {
    const sets = Array.from({ length: 6 }, (_, i) => set(`s${i}`, 'ラットプルダウン', 47.5, 10, NOW - (1000 - i * 160) * 1000));
    await openWith(page, { startedAt: NOW - 1000e3, ex: 'ラットプルダウン', sets, rest: { startedAt: NOW - 200e3, endsAt: NOW - 50e3 } });
    for (const [width, height] of [[390, 844], [393, 852], [390, 797], [430, 932]]) {
      await page.setViewportSize({ width, height });
      await expect(page.getByText(/レスト終わり/)).toBeVisible();
      const [word, number] = await page.evaluate(() => ['.log-over', '.log-entry .dial-num b'].map(s => { const b = document.querySelector(s).getBoundingClientRect(); return { top: b.top, bottom: b.bottom, size: b.height }; }));
      expect(word.bottom, `${width}×${height}`).toBeLessThanOrEqual(number.top + number.size * 0.12); // 数字の上には、字の高さの1割ほど、何もない所がある
      await expectTidy(page);
    }
  });

  test('背の低い画面と、「保存できていません」の間は、終わってからの時間を、いまのセットの行に出す', async ({ page }) => {
    const sets = Array.from({ length: 4 }, (_, i) => set(`s${i}`, 'ラットプルダウン', 47.5, 10, NOW - (1000 - i * 160) * 1000));
    await openWith(page, { startedAt: NOW - 1000e3, ex: 'ラットプルダウン', sets, rest: { startedAt: NOW - 200e3, endsAt: NOW - 50e3 } });
    const inRow = page.locator('.log-over-row'), above = page.locator('.log-over');
    await expect(inRow).toBeHidden();
    await expect(above).toHaveCSS('opacity', '1');
    for (const [width, height] of [[375, 667], [320, 568]]) {
      await page.setViewportSize({ width, height });
      await page.reload(); // 一覧がいちばん下まで送られるのは、画面を開いたときとセットが増えたとき
      await expect(inRow).toHaveText(/^終わり \+0:5\d$/);
      expect((await page.locator('.log-target').boundingBox()).height).toBeCloseTo(44, 1); // 「目安」が折れない
      expect((await page.locator('.log-set.now').evaluate(el => el.scrollWidth - el.clientWidth))).toBe(0);
      await expect(above).toHaveCSS('opacity', '0'); // 重さの数字の上には出さない
      const [word, row] = await page.evaluate(() => ['.log-over-row', '.log-sets'].map(s => { const b = document.querySelector(s).getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; }));
      expect(word.top).toBeGreaterThanOrEqual(row.top);
      expect(word.bottom).toBeLessThanOrEqual(row.bottom + 1);
      await expectTidy(page);
    }
  });

  test('4セット記録したあとの休憩中に数字を直しても、「レスト」の板が、重さの数字に重ならない', async ({ page }) => {
    const sets = Array.from({ length: 4 }, (_, i) => set(`s${i}`, 'ラットプルダウン', 62.5, 10, NOW - (1000 - i * 160) * 1000));
    await openWith(page, { startedAt: NOW - 1000e3, ex: 'ラットプルダウン', sets, rest: { startedAt: NOW - 20e3, endsAt: NOW + 130e3 } });
    await page.setViewportSize({ width: 402, height: 780 }); // iPhone 17 の、上下の空きを除いた高さ
    await press(page, /^次は 5セット目/);
    await settle(page);
    const [plate, number] = await page.evaluate(() => ['.log-peek', '.log-entry .dial-num b'].map(s => { const b = document.querySelector(s).getBoundingClientRect(); return { top: b.top, bottom: b.bottom, size: b.height }; }));
    expect(plate.bottom - 8).toBeLessThanOrEqual(number.top + number.size * 0.14); // 見える板は、押せる所より8px内側。数字の上には、字の高さの16%ほど、何もない所がある
  });

  test('ほかの種目へ移ったあとの、きつさの説明は、かぎかっこの途中で折れない', async ({ page }) => {
    const sets = [set('a', 'トライセプスプレスダウン', 25, 12, NOW - 20e3)];
    await openWith(page, { startedAt: NOW - 200e3, ex: 'ラットプルダウン', sets, rest: { startedAt: NOW - 20e3, endsAt: NOW + 130e3 } });
    for (const width of [402, 393, 375, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const words = page.locator('.log-effort p span');
      await expect(words).toHaveText('10は「もう限界」');
      expect((await words.boundingBox()).height, `${width}`).toBeLessThan(24);
    }
  });

  /** 音と、画面を消さない頼みを数える */
  const watch = page => page.addInitScript(() => {
    window.beeps = 0; window.locks = 0;
    const make = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () { window.beeps++; return make.call(this); };
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => {
      window.locks++;
      const lock = new EventTarget();
      lock.release = async () => { window.locks--; lock.dispatchEvent(new Event('release')); };
      return lock;
    } } });
  });
  const beeps = page => page.evaluate(() => window.beeps);
  const locks = page => page.evaluate(() => window.locks);

  test('終わりに音が鳴る。設定で切れる。記録している間は画面を消さず、終えたらやめる', async ({ page }) => {
    await watch(page);
    await open(page, { tab: 'log' });
    await pick(page, 'ラットプルダウン');
    expect(await locks(page)).toBe(0);
    await record(page);
    expect(await locks(page)).toBe(1);
    await page.clock.runFor(151_000);
    await expect.poll(() => beeps(page)).toBe(3);
    await expect(page.locator('.log-flash')).toHaveCount(1);
    await page.evaluate(() => localStorage.setItem('gym:sound', '0'));
    await page.reload();
    await expect(page.locator('h1')).toHaveText('ラットプルダウン');
    await expect.poll(() => locks(page)).toBe(1);
    await record(page);
    await page.clock.runFor(151_000);
    await expect(page.getByText(/レスト終わり/)).toBeVisible();
    expect(await beeps(page)).toBe(0);
    await save(page);
    await expect.poll(() => locks(page)).toBe(0);
  });

  test('休憩中に音が止められていたら（ほかのアプリへ移った・電話が来た）、動かしてから鳴らす。動かなければ、あとで遅れて鳴らさない', async ({ page }) => {
    await watch(page);
    await page.addInitScript(() => {
      const Real = window.AudioContext;
      window.AudioContext = class extends Real { constructor() { super(); window.sound = this; } };
    });
    await open(page, { tab: 'log' });
    await pick(page, 'ラットプルダウン');
    await record(page);
    await expect.poll(() => page.evaluate(() => window.sound.state)).toBe('running');
    await page.evaluate(() => window.sound.suspend());
    await page.clock.runFor(151_000);
    await expect.poll(() => beeps(page)).toBe(3);
    expect(await page.evaluate(() => window.sound.state)).toBe('running');
    // 押すまで動かせないとき
    await record(page);
    await page.evaluate(async () => {
      await window.sound.suspend();
      window.sound.resume = () => new Promise(ok => { window.wake = ok; });
    });
    await page.clock.runFor(155_000);
    await expect(page.getByText(/レスト終わり/)).toBeVisible();
    await page.evaluate(() => { delete window.sound.resume; return window.sound.resume().then(() => window.wake?.()); });
    await page.waitForTimeout(300);
    expect(await beeps(page)).toBe(3);
  });

  test('アプリを閉じている間に終わっていたら、鳴らさない。画面には、終わってからの時間が出る', async ({ page }) => {
    await watch(page);
    await openWith(page, { startedAt: NOW - 200e3, ex: 'ラットプルダウン', sets: [set('a', 'ラットプルダウン', 40, 10, NOW - 200e3)], rest: { startedAt: NOW - 200e3, endsAt: NOW - 50e3 } });
    await expect(page.getByText(/レスト終わり \+0:5\d/)).toBeVisible();
    await expect(page.locator('.log-water')).not.toHaveAttribute('data-on');
    await page.clock.runFor(5000);
    expect(await beeps(page)).toBe(0);
    await expect(page.locator('.log-flash')).toHaveCount(0);
  });

  test('ほかのタブにいる間に終わったら、知らせて、記録にもどれる', async ({ page }) => {
    await open(page, { tab: 'log' });
    await pick(page, 'ラットプルダウン');
    await record(page);
    await goTab(page, 'calendar');
    await page.clock.fastForward(150_000);
    await press(page, '記録へ');
    await expect(page.locator('h1')).toHaveText('ラットプルダウン');
    await expect(page.getByText(/レスト終わり \+/)).toBeVisible();
  });

  for (const width of [320, 390]) {
    test(`幅 ${width}px: 押した先の画面で終わったら、知らせは「もどる」の下に出る。消えるのを待たずに、もどれる`, async ({ page }) => {
      await page.setViewportSize({ width, height: 693 });
      await open(page, { tab: 'log' });
      await pick(page, 'ラットプルダウン');
      await record(page);
      await press(page, 'この種目のやり方・メモ');
      await page.clock.fastForward(150_000);
      const notice = page.locator('.toast'), back = page.getByRole('button', { name: 'もどる' });
      await expect(notice).toContainText('レストが終わりました');
      await expect(notice.getByRole('button', { name: '記録へ' })).toBeVisible();
      await settle(page); // 画面と知らせが、入り終わるまで
      const box = await notice.boundingBox(), above = await back.boundingBox();
      expect(box.y).toBeGreaterThanOrEqual(above.y + above.height - 4); // 押せる枠の下のふちだけは、少し重なる
      expect(box.x).toBeGreaterThanOrEqual(12);
      expect(box.x + box.width).toBeLessThanOrEqual(width - 12);
      // 上でシートを開いている間は、いつもの場所（題とつまみに、かぶらないように）
      const y = async () => Math.round((await notice.boundingBox()).y);
      await page.getByRole('button', { name: /^部位を変える/ }).click();
      await expect.poll(y).toBe(8);
      await page.keyboard.press('Escape');
      await expect.poll(y).toBe(Math.round(box.y));
      await back.click();
      await expect(page.locator('.page')).toHaveCount(0);
      await expect(notice).toBeVisible();
    });
  }
});

test('横向きでも、指で流せば「セットを記録」に届く', async ({ page }) => {
  for (const [width, height] of [[852, 393], [667, 375]]) {
    await page.setViewportSize({ width, height });
    await open(page, { tab: 'log' });
    if (width === 852) await pick(page, 'ラットプルダウン'); // 2回目は、選んだ種目が残っている
    await settle(page);
    await drag(page, [[width / 2, height * .6], [width / 2, height * .1]]);
    await expect.poll(() => page.evaluate(() => {
      const el = [...document.querySelectorAll('.log button')].find(b => b.textContent.includes('セットを記録')), box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.x + box.width / 2, box.bottom - 4));
    })).toBe(true);
  }
});

for (const width of [360, 430]) {
  test(`幅 ${width}px: 長い名前・重さがばらばらの前回でも、はみ出さない`, async ({ page, server }) => {
    await page.setViewportSize({ width, height: width === 360 ? 667 : 932 });
    const ex = server.tables.gym_exercises.find(e => e.name === 'シーテッドロウ');
    ex.name = 'ワンハンドダンベルロウ';
    const last = server.tables.gym_sets.filter(s => s.exercise_id === ex.id).slice(-3);
    last.forEach((s, i) => { s.kg = 22.5 + i * 2.5; });
    const at = NOW - 300e3;
    await openWith(page, { startedAt: at, plan: [item('ワンハンドダンベルロウ', 22.5, 10, 2), item('スミスインクラインプレス', 0, 10, 3, { change: 'first' })], ex: 'ワンハンドダンベルロウ', sets: [set('a', 'ワンハンドダンベルロウ', 122.5, 10, at, { rpe: 8.5, note: 'メモ' })] });
    await expectTidy(page);
    await record(page);
    await expectTidy(page);
    await press(page, /^次の種目へ/);
    await settle(page);
    await skip(page);
    await expect(page.locator('h1')).toHaveText('スミスインクラインプレス');
    await expectTidy(page);
    await press(page, /^終える/);
    await expectTidy(page);
  });
}
