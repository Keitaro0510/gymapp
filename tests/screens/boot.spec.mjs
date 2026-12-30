// 起動しないときの備え（index.html）。アプリの JavaScript が読めない・動かないときも、前の版で記録できるようにする
import { test, expect, open } from './app.mjs';

const help = page => page.locator('#boot-help');
const APP_JS = /\/assets\/index-[^/]+\.js$/;

test.describe('アプリの JavaScript が読めないとき', () => {
  test.use({ allowErrors: [/Failed to load resource/] });
  test('すぐに案内が出て、前の版を開ける', async ({ page }) => {
    await page.route(APP_JS, (route, request) => (request.url().includes('/old/') ? route.continue() : route.fulfill({ status: 404, body: '' })));
    await page.goto('./');
    await expect(help(page)).toBeVisible();
    await expect(help(page).getByRole('button', { name: '読み込み直す' })).toBeVisible();
    await help(page).getByRole('link', { name: '前の版を開く' }).click();
    await expect(page).toHaveURL(/\/old\/$/);
    await expect(page.getByRole('link', { name: '新しい版にもどる' })).toBeVisible();
  });
});

test('8秒たっても動き出さないときに案内が出る。遅れて動き出したら、自然に消える', async ({ page }) => {
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  await page.route(APP_JS, async route => { await wait; await route.continue(); });
  await page.goto('./', { waitUntil: 'commit' });
  await page.waitForTimeout(6000);
  await expect(help(page)).toBeHidden();
  await expect(help(page)).toBeVisible({ timeout: 4000 });
  release();
  await expect(page.locator('.tabbar')).toBeVisible();
  await expect(help(page)).toBeHidden();
});

test('ふつうに動いたときは、8秒たっても案内は出ない', async ({ page }) => {
  await open(page);
  await page.waitForTimeout(8500);
  await expect(help(page)).toBeHidden();
});
