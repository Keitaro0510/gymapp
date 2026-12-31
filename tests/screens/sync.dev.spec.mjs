// 記録を失わないこと（いちばん大事）。圏外・ログインの期限切れ・前の版（old/）との行き来で、送れていない記録が消えないか。
// 保存は、開発サーバーの上で、アプリが使っている関数（src/sync.ts の commit）をそのまま呼ぶ（記録の画面のテストとは別に、土台だけを確かめる）
import { test, expect, open, stored, FAKE_USER } from './app.mjs';

/** 新しい版で、1回分を保存する */
const save = (page, ex, kg) => page.evaluate(async ([ex, kg]) => {
  const { commit, newId } = await import('/src/sync.ts');
  const { saveWorkoutChanges } = await import('/src/gym-rows.ts');
  return commit(rows => saveWorkoutChanges(rows, [{ ex, kg, reps: 8, rpe: null, note: '' }], new Date(), newId));
}, [ex, kg]);

/** 前の版で、1回分を保存する（画面のボタンで） */
async function saveInOld(page, ex, kg) {
  await page.locator('#ex-sel').selectOption(ex);
  await page.locator('#w-kg').fill(String(kg));
  await page.locator('#w-reps').fill('8');
  await page.locator('[data-action="add-set"]').click();
  await page.locator('[data-action="save-workout"]').click();
}
const outboxKgs = async page => (await stored(page, 'outbox') ?? []).flatMap(op => op.changes.filter(c => c.table === 'gym_sets').map(c => Number(c.row.kg)));
const serverKgs = server => server.tables.gym_sets.filter(s => Number(s.kg) > 500).map(s => Number(s.kg)).sort();

/** 「戻る」で、閉じる前の画面のまま復元されたことにする（Playwright の Chrome は、復元そのものを止めているので、合図だけを送る） */
const restore = page => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));

test('圏外で保存した記録は、端末に残り、つながったら送る', async ({ page, server }) => {
  await open(page, { tab: 'calendar' });
  await expect(page.getByText('記録 45回')).toBeVisible();
  server.offline = true;
  expect(await save(page, 'ベンチプレス', 501)).toBe(true);
  await expect(page.getByText('記録 46回')).toBeVisible();
  const mark = page.getByRole('button', { name: '通信できません。送れていない変更 1件' });
  await expect(mark).toBeVisible();
  await page.reload();
  await expect(page.getByText('今日').first()).toBeVisible();
  expect(await outboxKgs(page)).toEqual([501]);
  server.offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => serverKgs(server), { timeout: 20_000 }).toEqual([501]); // 読み直しが終わってから送るので、混んでいると5秒を過ぎる
  await expect(mark).toHaveCount(0);
  expect(await outboxKgs(page)).toEqual([]);
});

test('前の版で圏外のまま保存した記録は、新しい版にもどって保存しても残る', async ({ page, server }) => {
  await open(page);
  server.offline = true;
  await page.getByRole('button', { name: '設定' }).click();
  await page.getByRole('button', { name: /前の版を開く/ }).click();
  await expect(page).toHaveURL(/\/old\/$/);
  await saveInOld(page, 'ベンチプレス', 502);
  await expect.poll(() => outboxKgs(page)).toEqual([502]);
  await page.goBack();
  await expect(page.locator('.tabbar')).toBeVisible();
  expect(await save(page, 'ベンチプレス', 503)).toBe(true);
  expect(await outboxKgs(page)).toEqual([502, 503]);
  server.offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => serverKgs(server), { timeout: 20_000 }).toEqual([502, 503]);
});

test('新しい版が古いメモリのまま復元されても、読み込み直すので、前の版の送信待ちを上書きしない', async ({ page, server }) => {
  await open(page);
  server.offline = true;
  // 新しい版を開いたまま、同じ端末の前の版（別の窓）で保存する
  const old = await page.context().newPage();
  await old.goto('./old/');
  await expect(old.locator('#ex-sel option')).not.toHaveCount(0);
  await saveInOld(old, 'ベンチプレス', 504);
  await expect.poll(() => outboxKgs(old)).toEqual([504]);
  await old.close();
  await page.evaluate(() => { window.stale = true; });
  await Promise.all([page.waitForEvent('load'), restore(page)]);
  expect(await page.evaluate(() => window.stale)).toBeUndefined();
  await expect(page.locator('.tabbar')).toBeVisible();
  expect(await save(page, 'ベンチプレス', 505)).toBe(true);
  expect(await outboxKgs(page)).toEqual([504, 505]);
});

test('前の版が古いメモリのまま復元されても、読み込み直すので、新しい版の送信待ちを上書きしない', async ({ page, server }) => {
  await page.goto('./old/');
  await expect(page.locator('#ex-sel option')).not.toHaveCount(0);
  server.offline = true;
  const next = await page.context().newPage();
  await open(next);
  expect(await save(next, 'ベンチプレス', 506)).toBe(true);
  await next.close();
  await Promise.all([page.waitForEvent('load'), restore(page)]);
  await expect(page.locator('#ex-sel option')).not.toHaveCount(0);
  await saveInOld(page, 'ベンチプレス', 507);
  await expect.poll(() => outboxKgs(page)).toEqual([506, 507]);
});

test('ほかの端末とぶつかったら、選んでもらうまで送らない。「あとで選ぶ」でたたんでも、しるしから開ける', async ({ page, server }) => {
  await open(page);
  const [bench] = server.tables.gym_exercises;
  server.editElsewhere('gym_exercises', bench.id, { notes: '別の端末で書いた' });
  await page.evaluate(async id => {
    const { commit } = await import('/src/sync.ts');
    commit(() => [{ table: 'gym_exercises', action: 'update', id, row: { notes: 'この端末で書いた' } }]);
  }, bench.id);
  const card = page.locator('.notice');
  await expect(card).toContainText('別の端末の変更とぶつかった');
  await card.getByRole('button', { name: 'あとで選ぶ' }).click();
  await expect(card).toHaveCount(0);
  expect(server.tables.gym_exercises.find(e => e.id === bench.id).notes).toBe('別の端末で書いた');
  await page.getByRole('button', { name: '確かめてほしいことがあります' }).click();
  await card.getByRole('button', { name: 'この端末の内容で上書き' }).click();
  await expect(card).toHaveCount(0);
  await expect.poll(() => server.tables.gym_exercises.find(e => e.id === bench.id).notes).toBe('この端末で書いた');
});

test.describe('ログインの期限（1時間）が切れているとき', () => {
  test.use({ login: 'expired', flowing: true });
  test.beforeEach(async ({ page, server }) => {
    // 前に使ったことのある端末（サーバーの写しがある）で、圏外のまま開く
    server.offline = true;
    await page.addInitScript(([k, v]) => { if (location.protocol === 'http:' && !localStorage.getItem(k)) localStorage.setItem(k, v); },
      [`gym:${FAKE_USER.id}:v1:server`, JSON.stringify({ rows: server.tables, epoch: 1, loadedAt: '2026-11-11T00:00:00Z' })]);
    await page.goto('./');
    await expect(page.locator('.tabbar'), 'すぐに始まる').toBeVisible({ timeout: 3000 });
  });

  test('圏外でも、端末の記録で始められ、保存できる。つながったら送る', async ({ page, server }) => {
    await page.getByRole('button', { name: 'カレンダー' }).click();
    await expect(page.getByText('記録 45回')).toBeVisible();
    expect(await save(page, 'ベンチプレス', 508)).toBe(true);
    expect(await outboxKgs(page)).toEqual([508]);
    server.offline = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(async () => { await page.clock.fastForward(5000); return serverKgs(server); }, { timeout: 20_000 }).toEqual([508]);
    await expect(page.locator('.notice')).toHaveCount(0);
  });

  test('前の版も、圏外で始められ、保存できる', async ({ page }) => {
    await page.goto('./old/');
    await expect(page.locator('#login-screen')).toBeHidden();
    await expect(page.locator('#ex-sel option')).not.toHaveCount(0, { timeout: 3000 });
    await saveInOld(page, 'ベンチプレス', 510);
    await expect.poll(() => outboxKgs(page)).toEqual([510]);
  });

  test('更新をあきらめたあと（約30秒）につながっても、「この変更を捨てる」は出ず、更新できしだい送る', async ({ page, server }) => {
    for (let i = 0; i < 12; i++) { await page.clock.fastForward(4000); await page.waitForTimeout(60); }
    await expect(page.locator('.tabbar'), 'ログイン画面にもどさない').toBeVisible();
    await expect(page.getByRole('button', { name: /^通信できません/ })).toBeVisible();
    expect(await save(page, 'ベンチプレス', 509)).toBe(true);
    // つながった直後は、まだログインを更新できていない（失敗のあと、しばらくは試さない作りのため）
    server.offline = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(500);
    expect(server.ops, 'ログインなしの鍵では送らない').toEqual([]);
    await expect(page.locator('.notice')).toHaveCount(0);
    expect(await outboxKgs(page)).toEqual([509]);
    await expect.poll(async () => { await page.clock.fastForward(10_000); return serverKgs(server); }, { timeout: 25_000 }).toEqual([509]);
    await expect(page.getByRole('button', { name: /^通信できません/ })).toHaveCount(0);
  });
});
