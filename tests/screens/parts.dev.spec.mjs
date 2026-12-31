// 部品の動き（parts.html）。iPhone で毎日触る ± とシートを、指の動きで確かめる
import { test, expect, drag, expectTidy, press } from './app.mjs';

test.use({ login: 'none', flowing: true, allowErrors: /わざと失敗させた/ });
test.beforeEach(async ({ page }) => {
  await page.goto('./parts.html');
  await expect(page.getByRole('heading', { name: '部品の一覧' })).toBeVisible();
});

const weight = page => page.getByRole('group', { name: '重さ' }).locator('b');
const plus = page => page.getByRole('button', { name: '重さを 2.5kg 増やす' });
const minus = page => page.getByRole('button', { name: '重さを 2.5kg 減らす' });
const sheet = page => page.locator('.sheet').last();
/** 動きが止まってからの位置 */
async function settled(locator) {
  let before = null;
  await expect.poll(async () => { const { y } = await locator.boundingBox(); const same = y === before; before = y; return same; }, { intervals: [120] }).toBe(true);
  return locator.boundingBox();
}

test('Dial: 1回押すと1つ、押し続けると続けて進み、離すと止まる', async ({ page }) => {
  await plus(page).tap();
  await expect(weight(page)).toHaveText('50');
  await press(page, plus(page), 1300);
  const after = Number(await weight(page).textContent());
  expect(after).toBeGreaterThanOrEqual(65);
  await page.waitForTimeout(400);
  expect(Number(await weight(page).textContent()), '離したあとは進まない').toBe(after);
});

test('Dial: 指が少しずれても続き、0 で止まって「自重」になる', async ({ page }) => {
  const box = await minus(page).boundingBox();
  const at = [box.x + box.width / 2, box.y + box.height / 2];
  await drag(page, [at, [at[0] + 60, at[1] + 30]], { ms: 400, hold: 2600 });
  await expect(weight(page)).toHaveText('自重');
  await expect(minus(page)).toHaveAttribute('aria-disabled', 'true');
  await minus(page).tap({ force: true });
  await expect(weight(page)).toHaveText('自重');
  await plus(page).tap();
  await expect(weight(page)).toHaveText('2.5');
});

test('Dial: キーボードでも1つずつ動く', async ({ page }) => {
  await plus(page).focus();
  await page.keyboard.press('Enter');
  await expect(weight(page)).toHaveText('50');
});

test('NumberPad: 数字を押すと開き、最初の数字で置き換わる。決定で入る', async ({ page }) => {
  await page.getByRole('button', { name: /^重さ 47.5kg/ }).tap();
  await expectTidy(page);
  for (const key of ['6', '2', '小数点', '5']) await page.locator('.pad').getByRole('button', { name: key, exact: true }).tap();
  await page.getByRole('button', { name: '決定' }).tap();
  await expect(sheet(page)).toHaveCount(0);
  await expect(weight(page)).toHaveText('62.5');
});

test('シート: 下に引くと閉じる。少しだけ引いて離すと、もどる', async ({ page }) => {
  await page.getByRole('button', { name: '短いシート' }).tap();
  const box = await settled(sheet(page));
  const top = [box.x + box.width / 2, box.y + 14];
  await drag(page, [top, [top[0], top[1] + 30]], { ms: 300, hold: 150 });
  expect(Math.abs((await settled(sheet(page))).y - box.y), '元の高さにもどる').toBeLessThan(1);
  await drag(page, [top, [top[0], top[1] + 170]], { ms: 160 });
  await expect(sheet(page)).toHaveCount(0);
});

test('シート: 中身を下までスクロールしたあとは、下になぞるとスクロールがもどる（閉じない）。一番上からは、引いて閉じられる', async ({ page }) => {
  await page.getByRole('button', { name: '長いシート' }).tap();
  await page.waitForTimeout(500);
  const body = page.locator('.sheet-body').last();
  const scrollTop = () => body.evaluate(el => el.scrollTop);
  await drag(page, [[195, 640], [195, 240]], { ms: 200, hold: 100 });
  await expect.poll(scrollTop).toBeGreaterThan(200);
  await page.waitForTimeout(400);
  const before = await scrollTop();
  await drag(page, [[195, 300], [195, 420]], { ms: 250, hold: 150 });
  await expect(sheet(page)).toBeVisible();
  expect(await scrollTop()).toBeLessThan(before);
  await body.evaluate(el => { el.scrollTop = 0; });
  await page.waitForTimeout(200);
  await drag(page, [[195, 300], [195, 760]], { ms: 260 });
  await expect(sheet(page)).toHaveCount(0);
});

test('シートの上にシート: 「戻る」で上から1枚ずつ閉じる。外側を押しても閉じる', async ({ page }) => {
  await page.getByRole('button', { name: '長いシート' }).tap();
  await page.getByRole('button', { name: '上にもう1枚' }).tap();
  await expect(page.locator('.sheet')).toHaveCount(2);
  await page.goBack();
  await expect(page.locator('.sheet')).toHaveCount(1);
  await page.waitForTimeout(500);
  await page.touchscreen.tap(195, 20);
  await expect(page.locator('.sheet')).toHaveCount(0);
  expect(await page.evaluate(() => history.state?.gymDepth ?? 0)).toBe(0);
});

test('確かめの画面: 「やめる」・「戻る」・外側は false、押したら true', async ({ page }) => {
  const ask = page.getByRole('button', { name: '確かめる（消す）' });
  const dialog = page.getByRole('alertdialog');
  for (const cancel of [() => dialog.getByRole('button', { name: 'やめる' }).tap(), () => page.goBack(), () => page.touchscreen.tap(195, 800)]) {
    await ask.tap();
    await expect(dialog).toBeVisible();
    await expectTidy(page);
    await cancel();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('やめました').first()).toBeVisible();
  }
  await ask.tap();
  await dialog.getByRole('button', { name: '消す' }).tap();
  await expect(page.getByText('消しました').first()).toBeVisible();
});

test('押した先の画面: 上に出た知らせを押しても、閉じない', async ({ page }) => {
  await page.getByRole('button', { name: '終わる' }).tap();
  await page.getByRole('button', { name: /種目の管理/ }).tap();
  await expect(page.locator('.page')).toBeVisible();
  await page.getByRole('button', { name: '元にもどす' }).tap();
  await expect(page.getByText('元にもどしました')).toBeVisible();
  await expect(page.locator('.page')).toBeVisible();
});

test('一覧の画面全体が、決まり（字の大きさ・押せる大きさ・はみ出し）どおり', async ({ page }) => {
  await expectTidy(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await expectTidy(page);
});
