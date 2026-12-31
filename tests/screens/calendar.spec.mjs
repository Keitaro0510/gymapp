// カレンダーの画面: 月の表・日の中身・削除・月の合計・履歴の一覧
import { computeMonthStats } from '../../src/stats.ts';
import { drag, expect, expectTidy, goTab, open, test } from './app.mjs';

const grid = page => page.locator('.cal-grid[data-on]');
const day = (page, name) => grid(page).getByRole('button', { name: new RegExp(`^${name}（`) });
const panel = page => page.locator('.cal-day-panel');
const title = page => page.locator('.cal-titles > :not([aria-hidden="true"])');
const showList = page => page.getByRole('radio', { name: '一覧' }).click();
/** 画面に、計算の失敗が出ていない */
const expectNoJunk = async page => expect(await page.locator('.app').innerText()).not.toMatch(/NaN|Infinity|undefined|null|\[object/);

let made = 0;
/** 偽のサーバーに、記録を1つ足す。sets は [種目, kg, 回数] */
function add(server, at, sets, more = {}) {
  const t = server.tables, n = String(++made).padStart(12, '0'), stamp = '2026-11-01T00:00:00.000000+00:00', id = `90000000-0000-4000-8000-${n}`;
  t.gym_workouts.push({ id, performed_at: new Date(at).toISOString(), date: at.slice(0, 10), note: '', position: 0, duration_sec: null, created_at: stamp, updated_at: stamp, ...more });
  sets.forEach(([ex, kg, reps, rpe = null, note = ''], i) => t.gym_sets.push({
    id: `9${String(i).padStart(7, '0')}-0000-4000-8000-${n}`, workout_id: id, exercise_id: t.gym_exercises.find(e => e.name === ex).id, kg, reps, rpe, note, position: i, created_at: stamp, updated_at: stamp,
  }));
  return id;
}
const clear = server => { server.tables.gym_workouts = []; server.tables.gym_sets = []; };

test('月の表: やった日に水がたまり、最後にやった日の中身が出る', async ({ page }) => {
  await open(page, { tab: 'calendar' });
  await expect(title(page)).toHaveText('11月2026年、5回');
  await expect(grid(page).locator('.did')).toHaveText(['1', '4', '7', '9', '11']);
  await expect(grid(page).locator('.did > i')).toHaveCount(5);
  await expect(day(page, '11月12日')).toHaveClass(/today/);
  await expect(day(page, '11月11日')).toHaveAttribute('aria-pressed', 'true');
  await expect(panel(page).locator('h2')).toHaveText('11月11日（水）背中・二頭');
  await expect(panel(page)).toContainText('懸垂');
  await expect(panel(page)).toContainText(/自重 × \d+・\d+/);
  await expectTidy(page);
  await expectNoJunk(page);
});

test('日を押すと、その日の中身になる。記録のない日も、何の日か分かる', async ({ page }) => {
  await open(page, { tab: 'calendar' });
  await day(page, '11月9日').click();
  await expect(panel(page).locator('h2')).toHaveText('11月9日（月）胸・肩・三頭');
  await expect(panel(page)).toContainText(/種目、\d+セット、合計 [\d,]+kg/);
  await day(page, '11月10日').click();
  await expect(panel(page)).toContainText('休んだ日');
  await day(page, '11月20日').click();
  await expect(panel(page)).toContainText('これからの日です');
  await day(page, '11月12日').click();
  await expect(panel(page)).toContainText('今日はまだ記録がありません');
  await panel(page).getByRole('button', { name: '記録する' }).click();
  await expect(page.locator('.tabbar button[aria-current="page"]')).toHaveText('記録');
});

test('左右のなぞりと矢印で、月を移る。最初の記録の月と今月の間だけ', async ({ page }) => {
  await open(page, { tab: 'calendar' });
  await expect(page.getByRole('button', { name: '次の月' })).toBeDisabled();
  await drag(page, [[90, 330], [300, 336]]);
  await expect(title(page)).toHaveText(/^10月2026年/);
  await expect(panel(page).locator('h2')).toContainText('10月');
  await drag(page, [[300, 330], [90, 336]]);
  await expect(title(page)).toHaveText(/^11月/);
  await drag(page, [[300, 330], [90, 336]]); // 先の月へは行かない
  await expect(title(page)).toHaveText(/^11月/);
  for (const m of [10, 9, 8, 7]) {
    await page.getByRole('button', { name: '前の月' }).click();
    await expect(title(page)).toHaveText(new RegExp(`^${m}月`));
  }
  await expect(page.getByRole('button', { name: '前の月' })).toBeDisabled();
  await drag(page, [[200, 300], [206, 700]]); // 縦のなぞりでは、めくらない
  await expect(title(page)).toHaveText(/^7月/);
});

test('年をまたいで移れる。記録のない月も落ちない', async ({ page, server }) => {
  add(server, '2025-12-30T19:00:00+09:00', [['ベンチプレス', 40, 10]]);
  await open(page, { tab: 'calendar' });
  for (let i = 0; i < 10; i++) await page.getByRole('button', { name: '前の月' }).click();
  await expect(title(page)).toHaveText('1月2026年');
  await expect(panel(page)).toHaveText('1月の記録はありません');
  await expect(page.getByRole('button', { name: /ふり返り/ })).toHaveCount(1); // 2026年だけ
  await page.getByRole('button', { name: '前の月' }).click();
  await expect(title(page)).toHaveText('12月2025年、1回');
  await expect(panel(page).locator('h2')).toHaveText('12月30日（火）胸');
  await expectNoJunk(page);
});

test('月の合計は、今までと同じ計算で、前の月との差が出る', async ({ page }) => {
  await open(page, { tab: 'calendar' });
  const totals = page.locator('section', { has: page.getByRole('heading', { name: '11月の合計' }) }).last();
  await expect(totals.getByText('前の月より')).toHaveCount(2);
  await expect(totals.locator('dl > div')).toHaveCount(4);
  await expect(totals).toContainText(/前の月より [+-]?\d+日/);
  await expect(totals).toContainText(/前の月より [+-]?[\d.]+%/);
});

test('同じ日に2回: 1回ずつ、時刻と中身が出て、片方だけ消せる', async ({ page, server }) => {
  add(server, '2026-11-09T07:10:00+09:00', [['クランチ', 0, 20], ['クランチ', 0, 18]], { duration_sec: 900 });
  await open(page, { tab: 'calendar' });
  await day(page, '11月9日').click();
  await expect(panel(page)).toContainText('2回、');
  await expect(panel(page).locator('h3')).toHaveText([/^1回目　7:10/, /^2回目　19:12/]);
  await expect(title(page)).toHaveText('11月2026年、6回');
  await panel(page).getByRole('button', { name: '1回目の記録を消す' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('11月9日（月） 7:10の記録を消しますか');
  await expect(dialog).toContainText('クランチ（2セット）');
  await dialog.getByRole('button', { name: '消す' }).click();
  await expect(title(page)).toHaveText('11月2026年、5回');
  await expect(panel(page).locator('h2')).toHaveText('11月9日（月）胸・肩・三頭');
  await expect.poll(() => server.tables.gym_workouts.filter(w => !w.deleted_at).length).toBe(45);
});

test('削除: 確かめてから消える。やめれば残る。サーバーからも消える', async ({ page, server }) => {
  await open(page, { tab: 'calendar' });
  const remove = panel(page).getByRole('button', { name: 'この記録を消す' }), dialog = page.getByRole('alertdialog');
  await remove.click();
  await expect(dialog).toContainText('11月11日（水） 19:05の記録を消しますか');
  await expect(dialog).toContainText(/懸垂、ラットプルダウン.*（12セット）/);
  await expect(dialog).toContainText('元にもどせません');
  await expectTidy(page);
  await dialog.getByRole('button', { name: 'やめる' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(grid(page).locator('.did')).toHaveCount(5);
  await remove.click();
  await dialog.getByRole('button', { name: '消す' }).click();
  await expect(grid(page).locator('.did')).toHaveCount(4);
  await expect(page.getByText('11月11日（水）の記録を消しました')).toBeVisible();
  await expect(panel(page).locator('h2')).toContainText('11月9日（月）'); // 次に新しい日へ
  await expect.poll(() => server.tables.gym_workouts.filter(w => !w.deleted_at).length).toBe(44);
});

test('圏外で消しても、つながったときにサーバーからも消える', async ({ page, server }) => {
  await open(page, { tab: 'calendar' });
  server.offline = true;
  await panel(page).getByRole('button', { name: 'この記録を消す' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '消す' }).click();
  await expect(grid(page).locator('.did')).toHaveCount(4);
  expect(server.tables.gym_workouts.filter(w => !w.deleted_at)).toHaveLength(45);
  server.offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => server.tables.gym_workouts.filter(w => !w.deleted_at).length, { timeout: 15_000 }).toBe(44);
});

test('メモと RPE、消した種目の記録も見られる', async ({ page, server }) => {
  add(server, '2026-11-12T12:00:00+09:00', [['スカルクラッシャー', 20, 12, 8, 'ひじが少し痛い'], ['スカルクラッシャー', 20, 10, null], ['ケトルベルスイング', 16, 15, 'きつい'], ['ケトルベルスイング', 24, 12]]);
  await open(page, { tab: 'calendar' });
  await expect(panel(page).locator('h2')).toContainText('11月12日（木）'); // 今日に記録があれば、今日
  await expect(panel(page)).toContainText('スカルクラッシャー');
  await expect(panel(page)).toContainText('20kg × 12・10');
  await expect(panel(page)).toContainText('1セット目 RPE 8');
  await expect(panel(page)).toContainText('ひじが少し痛い（1セット目）');
  await expect(panel(page)).toContainText('24kg × 12');
  await expectNoJunk(page);
});

test('一覧: 新しい順に全部。押すと中身が開き、そこからも消せる', async ({ page, server }) => {
  await open(page, { tab: 'calendar' });
  await page.getByRole('button', { name: 'これまでの記録 45回' }).click(); // 右上の切り替えのほかに、いちばん下の行からも開ける
  await expect(page.getByRole('radio', { name: '一覧' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.cal-titles')).toHaveText('45回2026年7月24日から');
  const rows = page.locator('.hist-row');
  await expect(rows.first()).toContainText('背中・二頭');
  await expect(rows.first()).toContainText(/水曜.*懸垂、ラットプルダウン/);
  expect((await rows.locator('u').allTextContents()).slice(0, 5)).toEqual(['11', '9', '7', '4', '1']);
  await expectTidy(page);
  await rows.nth(1).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('11月9日（月） 胸・肩・三頭');
  await expect(sheet).toContainText('19:12、');
  await expectTidy(page);
  await sheet.getByRole('button', { name: 'この記録を消す' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '消す' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('.cal-titles')).toHaveText(/^44回/);
  await expect.poll(() => server.tables.gym_workouts.filter(w => !w.deleted_at).length).toBe(44);
  // ほかのタブに移っても、選んだ見方のまま
  await goTab(page, 'log');
  await goTab(page, 'calendar');
  await expect(page.getByRole('radio', { name: '一覧' })).toHaveAttribute('aria-checked', 'true');
});

test('一覧: 700回あっても、見えている月の前後だけを描く', async ({ page, server }) => {
  clear(server);
  const last = Date.parse('2026-11-11T19:00:00+09:00');
  for (let i = 0; i < 700; i++) {
    const at = new Date(last - i * 2 * 86400_000 + 9 * 3600_000).toISOString().slice(0, 10);
    add(server, `${at}T19:00:00+09:00`, [['ベンチプレス', 60, 8], ['ベンチプレス', 60, 7]]);
  }
  await open(page, { tab: 'calendar' });
  await showList(page);
  await expect(page.locator('.cal-titles')).toHaveText('700回2023年1月13日から');
  await expect(page.locator('.hist-row').first()).toBeVisible();
  expect(await page.locator('.hist-row').count()).toBeLessThan(120);
  const screen = page.locator('.screen');
  await screen.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(page.locator('.hist-month').last().locator('.hist-row').last()).toBeInViewport();
  await expect(page.locator('.hist-month').last()).toHaveAttribute('aria-label', '2023年1月');
  expect(await page.locator('.hist-row').count()).toBeLessThan(120);
});

test('記録が1件もないとき: 次にすることが分かる', async ({ page, server }) => {
  clear(server);
  await open(page, { tab: 'calendar' });
  await expect(title(page)).toHaveText('11月2026年');
  await expect(panel(page)).toContainText('まだ記録がありません');
  await expect(page.getByRole('button', { name: /ふり返り/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '前の月' })).toBeDisabled();
  await expectTidy(page);
  await showList(page);
  await expect(page.getByText('まだ記録がありません')).toBeVisible();
  await expectTidy(page);
  await page.getByRole('button', { name: '最初の1回を記録する' }).click();
  await expect(page.locator('.tabbar button[aria-current="page"]')).toHaveText('記録');
});

test('自重だけの日にも水がたまり、数字がこわれない', async ({ page, server }) => {
  clear(server);
  add(server, '2026-11-10T19:00:00+09:00', [['懸垂', 0, 8], ['懸垂', 0, 6]]);
  await open(page, { tab: 'calendar' });
  await expect(grid(page).locator('.did > i')).toHaveCount(1);
  await expect(panel(page)).toContainText('自重 × 8・6');
  await expect(panel(page)).toContainText('1種目、2セット');
  await expect(panel(page)).not.toContainText('合計');
  await expectNoJunk(page);
  await showList(page);
  await expect(page.locator('.hist-row')).toContainText('自重');
  await expectNoJunk(page);
});

test.describe('動きを減らす設定', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('動かさずに、すぐ切り替わる', async ({ page }) => {
    await open(page, { tab: 'calendar' });
    await page.getByRole('button', { name: '前の月' }).click();
    await expect(title(page)).toHaveText(/^10月/);
    await expect(grid(page).locator('.did').first()).toBeInViewport();
    await drag(page, [[300, 330], [90, 336]]);
    await expect(title(page)).toHaveText(/^11月/);
  });
});

test('月の合計の数え方は、stats.ts と同じ（日数・重さ・セット・回数・種目・更新）', () => {
  const w = (date, sets) => ({ id: date, date, sets, note: '', durationSec: null });
  const s = computeMonthStats([w('2026-11-02T10:00:00', [{ ex: 'a', kg: 10, reps: 10 }]), w('2026-11-02T18:00:00', [{ ex: 'a', kg: 12, reps: 5 }, { ex: 'b', kg: 0, reps: 8 }])], 2026, 10);
  expect([s.days, s.totalWeight, s.totalSets, s.totalReps, s.exCount]).toEqual([1, 160, 3, 23, 2]);
});
