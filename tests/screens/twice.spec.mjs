// 速く2回押したときの2回目が、入れ替わって出てきた別のボタンに当たらない（src/react/second-tap.ts）
import { test, expect, open, pressTwice, FAKE_USER, NOW } from './app.mjs';

const dialog = page => page.getByRole('dialog').last();
/** 要素の中の、左から right・上から半分の所 */
const at = async (locator, right = 0.5) => { const b = await locator.boundingBox(); return [b.x + b.width * right, b.y + b.height / 2]; };
/** 開く・閉じる動きが終わるまで */
const settle = page => page.waitForTimeout(700);
const SETS = [{ id: 'a', ex: 'ラットプルダウン', kg: 47.5, reps: 10, rpe: null, note: '', at: NOW - 300e3 }];
async function openLog(page) {
  await page.addInitScript(([key, text]) => { if (location.protocol === 'http:' && !localStorage.getItem(key)) localStorage.setItem(key, text); },
    [`gym:${FAKE_USER.id}:draft`, JSON.stringify({ v: 1, startedAt: NOW - 300e3, sets: SETS, plan: [], ex: 'ラットプルダウン', rest: null })]);
  await open(page, { tab: 'log' });
}
const openPad = scope => scope.getByRole('group', { name: '重さ', exact: true }).getByRole('button', { name: /押すと数字を入力/ }).click();

for (const slid of [0, 300]) { // 2回目が当たるまでに、閉じる・開く動きがどれだけ進んでいるか（画面の時計では、どちらも0.05秒後）
  test.describe(`2回目が ${slid}ms 分進んだ画面に当たるとき`, () => {
    test('セットを直すとき、数字の「決定」を2回押しても、そのセットは消えず、直すシートも閉じない', async ({ page }) => {
      await openLog(page);
      for (const right of [0.25, 0.75]) { // 左寄りの下には「消す」、右寄りの下には「決定」がある
        await page.locator('button.log-set').first().click();
        await settle(page);
        await openPad(page.locator('.log-edit'));
        await settle(page);
        await pressTwice(page, await at(dialog(page).getByRole('button', { name: '決定' }), right), slid);
        await expect(page.locator('.pad')).toHaveCount(0);
        await settle(page);
        await expect(page.locator('.log-edit')).toBeVisible();
        await expect(page.locator('button.log-set')).toHaveCount(1);
        await page.locator('.log-edit').getByRole('button', { name: '決定' }).click(); // 1回なら、いつもどおり閉じる
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
    });

    test('記録の画面の数字の「決定」を2回押しても、下のタブは変わらない', async ({ page }) => {
      await openLog(page);
      await openPad(page.locator('.log-entry'));
      await settle(page);
      await pressTwice(page, await at(dialog(page).getByRole('button', { name: '決定' }), 0.1), slid);
      await settle(page);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.locator('.tabbar [aria-current="page"]')).toHaveText('記録');
    });

    test('「メニューから外す」を2回押しても、メニューは始まらない', async ({ page }) => {
      await open(page);
      await page.getByRole('button', { name: 'メニューを組む' }).click();
      const rows = page.locator('.menu-row'), count = await rows.count();
      await dialog(page).getByRole('button', { name: /替える・外す/ }).first().click();
      await settle(page);
      await pressTwice(page, await at(page.getByRole('button', { name: 'メニューから外す' })), slid);
      await settle(page);
      await expect(page.locator('.menu')).toBeVisible();
      await expect(rows).toHaveCount(count - 1);
    });

    test('記録の画面の上の「もどる」を2回押しても、「種目を選ぶ」は開かない', async ({ page }) => {
      await openLog(page);
      await page.getByRole('button', { name: 'この種目のやり方・メモ' }).click();
      await settle(page);
      await pressTwice(page, await at(page.getByRole('button', { name: 'もどる' })), slid);
      await settle(page);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test('「この種目を消す」を2回押しても、確かめの画面は出たまま。消えない', async ({ page, server }) => {
      const alive = () => server.tables.gym_exercises.filter(e => !e.deleted_at).length, before = alive();
      await open(page);
      await page.getByRole('button', { name: '設定' }).first().click();
      await page.getByRole('button', { name: /種目の管理/ }).click();
      await page.locator('.sort-list').getByRole('button', { name: /^バーベルスクワット/ }).click();
      await settle(page);
      const remove = page.getByRole('button', { name: 'この種目を消す' });
      await remove.scrollIntoViewIfNeeded();
      await pressTwice(page, await at(remove), slid);
      await settle(page);
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page.getByRole('button', { name: 'やめる' }).click();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      expect(alive()).toBe(before);
    });
  });
}
