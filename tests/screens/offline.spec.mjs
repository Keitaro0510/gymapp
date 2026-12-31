// 端末に入れておくファイル（sw.js）。本物の Service Worker を動かして、圏外で開けるかを確かめる
import { test, expect, open } from './app.mjs';

test.use({ serviceWorkers: 'allow' });

const cached = page => page.evaluate(async () => {
  const out = {};
  for (const name of await caches.keys()) out[name.replace(/-[0-9a-f]{12}$/, '')] = (await (await caches.open(name)).keys()).map(r => new URL(r.url).pathname);
  return out;
});
/** アプリのファイルも圏外にする（偽のサーバーだけでなく、手元の配信も止める） */
async function goOffline(context, server) {
  server.offline = true;
  await context.setOffline(true);
}

test('一度開けば、圏外でも開けて、記録が見える。前の版も開ける', async ({ page, context, server }) => {
  await open(page);
  await expect.poll(async () => Object.keys(await cached(page)).sort(), { timeout: 15_000 }).toEqual(expect.arrayContaining(['gymapp', 'gymapp-old']));
  await expect.poll(async () => (await cached(page))['gymapp-old'].length).toBeGreaterThan(2);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await goOffline(context, server);
  await page.reload();
  await expect(page.locator('.tabbar')).toBeVisible();
  await page.getByRole('button', { name: 'カレンダー' }).click();
  await expect(page.getByText('記録 45回')).toBeVisible();

  await page.getByRole('button', { name: '設定' }).click();
  await page.getByRole('button', { name: /前の版を開く/ }).click();
  await expect(page.getByRole('link', { name: '新しい版にもどる' })).toBeVisible();
  await expect(page.locator('#ex-sel option')).not.toHaveCount(0);
  await page.getByRole('link', { name: '新しい版にもどる' }).click();
  await expect(page.locator('.tabbar')).toBeVisible();
});

test('入れてあるファイルが消えていても、次に開いたときに取り直す（同じ住所の別のアプリが消すことがあるため）', async ({ page, context, server }) => {
  await open(page);
  await expect.poll(async () => Object.keys(await cached(page)).sort(), { timeout: 15_000 }).toEqual(expect.arrayContaining(['gymapp', 'gymapp-old']));
  await expect.poll(async () => (await cached(page))['gymapp-old'].length).toBeGreaterThan(2); // 前の版を入れ終わるまで待つ（途中で数えると、あとの比べ方が合わない）
  const before = await cached(page);
  await page.evaluate(async () => { for (const name of await caches.keys()) await caches.delete(name); });
  await page.reload();
  await expect(page.locator('.tabbar')).toBeVisible();
  await expect.poll(async () => (await cached(page)).gymapp?.length, { timeout: 15_000 }).toBe(before.gymapp.length);
  await expect.poll(async () => (await cached(page))['gymapp-old']?.length).toBe(before['gymapp-old'].length);
  await goOffline(context, server);
  await page.reload();
  await expect(page.locator('.tabbar')).toBeVisible();
});

test('ほかのアプリのキャッシュには触らない', async ({ page }) => {
  await page.goto('./old/'); // まだ Service Worker を登録していないページ
  await page.evaluate(async () => { await (await caches.open('maney-1234')).put('/maney-app/x', new Response('x')); await caches.open('gymapp-000000000000'); });
  await open(page);
  await expect.poll(async () => page.evaluate(() => caches.keys()), { timeout: 15_000 }).toEqual(expect.arrayContaining(['maney-1234']));
  await expect.poll(async () => (await page.evaluate(() => caches.keys())).includes('gymapp-000000000000')).toBe(false);
  expect(await page.evaluate(() => caches.keys())).toContain('maney-1234');
});
