// アプリの枠: ログイン・タブ・重ねて開く画面・「戻る」
import { test, expect, expectTidy, goTab, open } from './app.mjs';

const titles = page => page.locator('.page h1').allTextContents();

test('ログイン済みなら、今日の画面から始まり、サーバーの記録が出る', async ({ page }) => {
  await open(page);
  await expect(page.locator('.tabbar button[aria-current="page"]')).toHaveText('今日');
  await expect(page.locator('html')).not.toHaveAttribute('data-boot-failed');
  await goTab(page, 'calendar');
  await expect(page.getByText('記録 45回')).toBeVisible();
});

test('4つのタブを行き来できる。光が、押したタブへ動く', async ({ page }) => {
  await open(page);
  for (const [i, tab] of ['today', 'log', 'calendar', 'analysis'].entries()) {
    await goTab(page, tab);
    await expect(page.locator('.tabbar .beam')).toHaveAttribute('style', `transform: translateX(${i * 100}%);`);
    await expect(page.locator('.screen')).toHaveCount(1);
    await expectTidy(page);
  }
});

test('同じタブを押すと、一番上にもどる', async ({ page }) => {
  await open(page, { tab: 'calendar' });
  const screen = page.locator('.screen');
  await screen.evaluate(el => { el.scrollTop = 900; });
  await goTab(page, 'calendar');
  await expect.poll(() => screen.evaluate(el => el.scrollTop)).toBe(0);
});

test('設定 → 種目の管理 → 種目と重ねて開き、「戻る」で1つずつ閉じる', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: '設定' }).click();
  await expectTidy(page);
  await page.getByRole('button', { name: /種目の管理/ }).click();
  await page.getByRole('button', { name: 'ラットプルダウン' }).click();
  await expect.poll(() => titles(page)).toEqual(['設定', '種目の管理', 'ラットプルダウン']);
  await expectTidy(page);
  await page.goBack();
  await expect.poll(() => titles(page)).toEqual(['設定', '種目の管理']);
  await page.locator('.page').last().getByRole('button', { name: 'もどる' }).click();
  await expect.poll(() => titles(page)).toEqual(['設定']);
  await page.goBack();
  await expect.poll(() => titles(page)).toEqual([]);
  await expect(page.locator('.tabbar')).toBeVisible();
  expect(await page.evaluate(() => history.state?.gymDepth ?? 0)).toBe(0);
});

test('押した先の画面もシートも、開くときに、すべって入る', async ({ page }) => {
  await open(page);
  /** 押してから、いちばん上の画面が動き始めるまで待つ（動かずに、ぱっと出たら、終わらない） */
  const slides = async (button, kind) => {
    await page.evaluate(k => { window.slid = false; addEventListener('transitionrun', e => { if (e.target.matches(k) && e.propertyName === 'transform') window.slid = true; }); }, kind);
    await page.getByRole('button', { name: button, exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.slid)).toBe(true);
    await page.goBack();
    await expect(page.locator(kind)).toHaveCount(0);
  };
  await slides('設定', '.page');
  await slides('メニューを組む', '.sheet');
});

test('「進む」を押しても、閉じた画面は開かず、アプリは動き続ける', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: '設定' }).click();
  await expect.poll(() => titles(page)).toEqual(['設定']);
  await page.goBack();
  await expect.poll(() => titles(page)).toEqual([]);
  await page.goForward();
  await page.waitForTimeout(300);
  expect(await titles(page)).toEqual([]);
  await page.getByRole('button', { name: '設定' }).click();
  await expect.poll(() => titles(page)).toEqual(['設定']);
});

test('重ねて開いたまま読み込み直しても、最初の「戻る」が空振りしない', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: '設定' }).click();
  await page.getByRole('button', { name: /種目の管理/ }).click();
  await expect.poll(() => titles(page)).toEqual(['設定', '種目の管理']);
  await page.reload();
  await expect(page.locator('.tabbar')).toBeVisible();
  await expect.poll(() => page.evaluate(() => history.state?.gymDepth ?? 0)).toBe(0);
  await page.getByRole('button', { name: '設定' }).click();
  await expect.poll(() => titles(page)).toEqual(['設定']);
  await page.goBack();
  await expect.poll(() => titles(page)).toEqual([]);
});

test.describe('幅の違う iPhone', () => {
  for (const [width, height] of [[360, 640], [375, 667], [430, 932]]) {
    test(`${width}×${height} で、はみ出さない`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page);
      for (const tab of ['today', 'log', 'calendar', 'analysis']) { await goTab(page, tab); await expectTidy(page); }
      await page.getByRole('button', { name: '設定' }).click();
      await expectTidy(page);
    });
  }
});

test.describe('ログインしていないとき', () => {
  test.use({ login: 'none' });
  test('ログイン画面が出る。サーバーには何も送らない', async ({ page, server }) => {
    await page.goto('./');
    await expect(page.getByRole('button', { name: 'Google でログイン' })).toBeVisible();
    await expect(page.locator('.tabbar')).toHaveCount(0);
    expect(await page.evaluate(() => window.__started)).toBe(true);
    await expectTidy(page);
    expect(server.ops).toEqual([]);
  });
});
