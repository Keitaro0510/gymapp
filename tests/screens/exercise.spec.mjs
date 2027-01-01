// 種目の管理と、種目のページ
import { test, expect, drag, expectTidy, FAKE_USER, open, stored } from './app.mjs';

const expectPages = (page, titles) => expect.poll(() => page.locator('.page h1').allTextContents()).toEqual(titles);
async function openList(page) {
  await page.getByRole('button', { name: '設定' }).click();
  await page.getByRole('button', { name: /種目の管理/ }).click();
  await expectPages(page, ['設定', '種目の管理']);
}
async function openExercise(page, name) {
  await openList(page);
  await page.locator('.sort-list').getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expectPages(page, ['設定', '種目の管理', name]);
}
const row = (page, name) => page.locator('.sort-list > li').filter({ hasText: name });
const names = page => page.locator('.sort-list .row-title').allTextContents().then(list => list.map(t => t.replace(/メモあり|動画あり/g, '')));
const onServer = (server, name) => server.tables.gym_exercises.find(e => e.name === name);
/** サーバーの、消していない種目を並び順に */
const orderOnServer = server => server.tables.gym_exercises.filter(e => !e.deleted_at).sort((a, b) => a.position - b.position).map(e => e.name);

// ---------- 種目の管理 ----------

test('一覧: 部位・メモと動画の印が出る。部位がない種目があれば知らせる', async ({ page }) => {
  await open(page);
  await openList(page);
  await expect(page.locator('.sort-list > li')).toHaveCount(17);
  await expect(row(page, 'ベンチプレス')).toContainText('胸　補助: 肩（前部）・上腕三頭筋');
  await expect(row(page, 'ベンチプレス')).toContainText('メモあり');
  await expect(row(page, 'ベンチプレス')).toContainText('動画あり');
  await expect(row(page, 'ダンベルフライ')).not.toContainText('あり');
  await expect(row(page, 'ケトルベルスイング')).toContainText('部位: 未設定');
  await expect(page.getByText('部位がまだの種目が1つあります')).toBeVisible();
  await expectTidy(page);
  await page.getByRole('button', { name: '編集' }).click();
  await expectTidy(page);
});

test('足す: いくつか選んで1回で足せる。標準の部位が入り、消した種目は前の記録とつながる', async ({ page, server }) => {
  await open(page);
  await openList(page);
  await page.getByRole('button', { name: /種目を足す/ }).click();
  await expectTidy(page);
  await page.getByRole('button', { name: '足す', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('種目名を書くか、下から選んでください');
  const sheet = page.locator('.sheet');
  await expect(sheet.getByRole('button', { name: 'ベンチプレス', exact: true })).toHaveCount(0); // もうある種目は、候補に出ない
  await sheet.getByRole('button', { name: 'スカルクラッシャー' }).click(); // 前に使っていた種目
  await page.getByLabel('種目名').fill('すみすいん'); // ひらがなでも、しぼれる
  await sheet.getByRole('button', { name: 'スミスインクラインプレス' }).click();
  await page.getByLabel('種目名').fill('');
  await page.getByRole('button', { name: '2種目を足す' }).click();
  await expect(page.locator('.sort-list > li')).toHaveCount(19);
  await expect(page.getByText('2種目を足しました')).toBeVisible();
  await expect(row(page, 'スミスインクラインプレス')).toBeInViewport();
  await expect.poll(() => server.ops.length).toBe(1); // まとめて1回の操作
  expect(onServer(server, 'スミスインクラインプレス')).toMatchObject({ primary_muscle: 'chest', secondary_muscles: ['delt_front', 'triceps'], deleted_at: null });
  expect(server.tables.gym_exercises.filter(e => e.name === 'スカルクラッシャー')).toHaveLength(1);
  expect(onServer(server, 'スカルクラッシャー').deleted_at).toBe(null);
  await row(page, 'スカルクラッシャー').getByRole('button').click();
  await expect(page.getByText('全部で4日')).toBeVisible();
});

test('足す: ない種目は、名前を書いて足す。前後の空白は取り、同じ名前は断る', async ({ page, server }) => {
  await open(page);
  await openList(page);
  await page.getByRole('button', { name: /種目を足す/ }).click();
  await page.getByLabel('種目名').fill('ベンチプレス');
  await page.locator('.sheet .btn-go').click();
  await expect(page.getByRole('alert')).toHaveText('「ベンチプレス」は、もう一覧にあります');
  await page.getByLabel('種目名').fill('  <b>わたし</b>の種目  ');
  await page.locator('.sheet .btn-go').click();
  await expect(page.locator('.sort-list > li')).toHaveCount(18);
  await expect(page.locator('.sort-list b')).toHaveCount(0);
  await expect.poll(() => onServer(server, '<b>わたし</b>の種目')?.primary_muscle).toBe(null);
  expect(server.ops).toHaveLength(1);
});

test('並べ替え: つまみで動かすと、離したときに1回だけ保存する。種目のページは開かない', async ({ page, server }) => {
  await open(page);
  await openList(page);
  await page.getByRole('button', { name: '編集' }).click();
  const before = await names(page);
  const grip = name => page.getByRole('button', { name: new RegExp(`^${name}を並べ替える`) });
  const at = async name => { const b = await grip(name).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const from = await at('ベンチプレス'), to = await at('トライセプスプレスダウン');
  await drag(page, [from, [from[0], from[1] + 30], [to[0], to[1] + 8]], { ms: 400, hold: 200 });
  const want = [...before.slice(1, 4), 'ベンチプレス', ...before.slice(4)];
  await expect.poll(() => names(page)).toEqual(want);
  await expect.poll(() => orderOnServer(server)).toEqual(want);
  expect(server.ops).toHaveLength(1);
  await expect(page.locator('.sort-list [style*="translate"]')).toHaveCount(0); // 動かした跡が残らない
  await expectPages(page, ['設定', '種目の管理']);

  // 端に寄せると、一覧が動いて、遠くまで運べる
  const start = await at('ベンチプレス');
  const box = await page.locator('.page-body').last().boundingBox();
  await drag(page, [start, [start[0], box.y + box.height - 6]], { ms: 300, hold: 1600 });
  await expect.poll(async () => (await names(page)).indexOf('ベンチプレス')).toBeGreaterThan(9);
  await expect.poll(() => orderOnServer(server)).toEqual(await names(page));

  // つまんだまま、別の指で「完了」を押しても、次にまた動かせる
  const ops = server.ops.length;
  const held = await grip((await names(page))[0]).boundingBox();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: held.x + 20, y: held.y + 20, id: 1 }] });
  await page.getByRole('button', { name: '完了' }).evaluate(el => el.click());
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  expect(server.ops).toHaveLength(ops);
  await page.getByRole('button', { name: '編集' }).click();
  await expect(page.locator('.sort-list[data-sorting]')).toHaveCount(0);

  // 矢印キーと、読み上げの「上へ」
  const now = await names(page);
  await grip(now[2]).focus();
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => names(page)).toEqual([now[0], now[2], now[1], ...now.slice(3)]);
  await expect(grip(now[2])).toBeFocused();
  await page.getByRole('button', { name: `${now[2]}を下へ` }).evaluate(el => el.click());
  await expect.poll(() => names(page)).toEqual(now);
  await page.reload();
  await openList(page);
  await expect.poll(() => names(page)).toEqual(now);
});

test('消す: 確かめてから消え、「元にもどす」で元の場所に戻る。過去の記録は残る', async ({ page, server }) => {
  await open(page);
  await openList(page);
  const before = await names(page);
  await page.getByRole('button', { name: '編集' }).click();
  await page.getByRole('button', { name: '懸垂を消す' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('これまでの記録（12日分）は残ります');
  await page.getByRole('button', { name: 'やめる' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  expect(server.ops).toEqual([]);
  await page.getByRole('button', { name: '懸垂を消す' }).click();
  await page.getByRole('button', { name: '一覧から消す' }).click();
  await expect(page.locator('.sort-list > li')).toHaveCount(16);
  await expect.poll(() => Boolean(onServer(server, '懸垂').deleted_at)).toBe(true);
  expect(server.tables.gym_sets.filter(s => s.exercise_id === onServer(server, '懸垂').id)).toHaveLength(36);
  await page.getByRole('button', { name: '元にもどす' }).click();
  await expect.poll(() => names(page)).toEqual(before);
  await expect.poll(() => orderOnServer(server)).toEqual(before);
});

test('種目のページから消すと、一覧にもどる', async ({ page, server }) => {
  await open(page);
  await openExercise(page, 'ダンベルカール');
  await page.getByRole('button', { name: 'この種目を消す' }).click();
  await page.getByRole('button', { name: '一覧から消す' }).click();
  await expectPages(page, ['設定', '種目の管理']);
  await expect(row(page, 'ダンベルカール')).toHaveCount(0);
  await expect.poll(() => Boolean(onServer(server, 'ダンベルカール').deleted_at)).toBe(true);
});

// ---------- 種目のページ ----------

test('最高の重さ・最近の記録が出る。自重の種目は回数、記録のない種目は案内', async ({ page }) => {
  await open(page);
  await openExercise(page, 'ベンチプレス');
  await expect(page.getByText('最高重量')).toBeVisible();
  await expect(page.locator('.page-body').last()).toContainText('62.5kg × 9・8・7');
  await expect(page.getByText('全部で11日')).toBeVisible();
  await page.getByRole('button', { name: /前の記録も見る（あと6日）/ }).click();
  await expect(page.getByRole('button', { name: /前の記録も見る/ })).toHaveCount(0);
  await expectTidy(page);
  await page.goBack();
  await expectPages(page, ['設定', '種目の管理']);

  await row(page, '懸垂').getByRole('button').click();
  await expect(page.getByText('最多回数')).toBeVisible();
  await expect(page.locator('.page-body').last()).toContainText(/自重 × \d+・\d+・\d+/);
  await page.goBack();
  await expectPages(page, ['設定', '種目の管理']);

  await page.getByRole('button', { name: /種目を足す/ }).click();
  await page.locator('.sheet').getByRole('button', { name: 'チェストディップ' }).click();
  await page.locator('.sheet .btn-go').click();
  await row(page, 'チェストディップ').getByRole('button').click();
  await expect(page.getByText('まだ記録がありません')).toBeVisible();
  await expect(page.locator('.page').last()).not.toContainText(/NaN|Infinity|undefined|null/);
  await page.getByRole('button', { name: 'この種目を記録する' }).click();
  await expect(page.locator('.tabbar button[aria-current="page"]')).toHaveText('記録');
  await expect(page.locator('.page')).toHaveCount(0);
  const draft = await page.evaluate(k => localStorage.getItem(k), `gym:${FAKE_USER.id}:draft`);
  expect(JSON.parse(draft).ex).toBe('チェストディップ'); // 記録の画面で、この種目が選ばれている
});

test('部位: 体か札で選ぶ。主と同じ部位は補助に選べない。保存するまでは変わらない', async ({ page, server }) => {
  await open(page);
  await openExercise(page, 'ケトルベルスイング');
  await page.getByRole('button', { name: '部位を選ぶ' }).click();
  await expectTidy(page);
  const sheet = page.locator('.sheet');
  const chip = name => sheet.getByRole('button', { name, exact: true });
  const body = await sheet.getByRole('img').first().boundingBox();
  await page.touchscreen.tap(body.x + body.width * .4, body.y + body.height * .25); // 前を向いた体の、胸を押す
  await expect(chip('胸')).toHaveAttribute('aria-pressed', 'true');
  await chip('臀部').click(); // 主は1つだけ
  await expect(chip('胸')).toHaveAttribute('aria-pressed', 'false');
  await sheet.getByRole('radio', { name: '補助' }).click();
  await expect(chip('臀部')).toBeDisabled();
  await chip('ハムストリング').click();
  await chip('大腿四頭筋').click();
  await expect(page.locator('.veil')).toHaveCSS('opacity', '1'); // 押した先の画面の上でも、後ろを暗くする
  await page.goBack(); // 保存しないで閉じる
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('.veil')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '部位を選ぶ' })).toBeVisible();
  expect(server.ops).toEqual([]);

  await page.getByRole('button', { name: '部位を選ぶ' }).click();
  await expect(chip('臀部')).toHaveAttribute('aria-pressed', 'false'); // 前の選びかけは残らない
  await sheet.getByRole('radio', { name: '補助' }).click();
  await chip('臀部').click();
  await chip('ハムストリング').click();
  await sheet.getByRole('radio', { name: '主に効く所' }).click();
  await chip('臀部').click(); // 主に選ぶと、補助から外れる
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByText('部位を保存しました')).toBeVisible();
  await expect.poll(() => onServer(server, 'ケトルベルスイング')).toMatchObject({ primary_muscle: 'glutes', secondary_muscles: ['hamstrings'] });
  await page.getByRole('button', { name: '部位を変える。主に臀部、補助にハムストリング' }).click();
  await chip('臀部').click(); // もう一度押すと、未設定にもどせる
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect.poll(() => onServer(server, 'ケトルベルスイング').primary_muscle).toBe(null);
});

test('部位: 後ろの体の背骨の両わきは、腰なら脊柱起立筋、その上は、光っているほうが選ばれる', async ({ page }) => {
  await open(page);
  await openExercise(page, 'ケトルベルスイング');
  await page.getByRole('button', { name: '部位を選ぶ' }).click();
  await expectTidy(page);
  const sheet = page.locator('.sheet'), body = await sheet.getByRole('img').nth(1).boundingBox();
  const on = name => expect(sheet.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
  const tap = y => page.touchscreen.tap(body.x + body.width * 286 / 600, body.y + body.height * y / 1380), WAIST = 540, UPPER = 410;
  await tap(UPPER); await on('僧帽筋・菱形筋');
  await tap(WAIST); await on('脊柱起立筋');
  await tap(UPPER); // いまは脊柱起立筋の帯が光っているので、それを押したことになり、外れる
  await expect(sheet.locator('[aria-pressed="true"]')).toHaveCount(0);
});

test('メモ: 欄を離れる・画面を閉じる・アプリが裏に回る、のどれでも保存される', async ({ page, server }) => {
  await open(page);
  await openExercise(page, 'ダンベルフライ');
  const memo = page.getByLabel('やり方のメモ');
  const saved = () => onServer(server, 'ダンベルフライ').notes;
  await expect(memo).toHaveAttribute('maxlength', '5000');
  await memo.fill('ひじを少し曲げたまま\n<script>おろす</script>');
  await memo.blur();
  await expect.poll(saved).toBe('ひじを少し曲げたまま\n<script>おろす</script>');
  await expect(page.getByText('保存しました')).toBeVisible();

  await memo.fill('裏に回ったとき');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.visibilityState;
  });
  await expect.poll(saved).toBe('裏に回ったとき');

  await memo.fill('閉じたとき');
  await page.goBack();
  await expectPages(page, ['設定', '種目の管理']);
  await expect.poll(saved).toBe('閉じたとき');
  await expect(row(page, 'ダンベルフライ')).toContainText('メモあり');
  const count = server.ops.length;
  await row(page, 'ダンベルフライ').getByRole('button').click();
  await expect(memo).toHaveValue('閉じたとき');
  await memo.focus();
  await memo.blur();
  await page.goBack();
  await expectPages(page, ['設定', '種目の管理']);
  expect(server.ops).toHaveLength(count); // 変えていなければ、送らない
  expect(server.ops.at(-1).changes).toEqual([expect.objectContaining({ table: 'gym_exercises', action: 'update', row: { notes: '閉じたとき' } })]);
});

test('動画のリンク: 今と同じ検査。保存できたリンクだけ、開くボタンになる', async ({ page, server }) => {
  await open(page);
  await openExercise(page, 'ダンベルフライ');
  const link = page.getByLabel('動画のリンク');
  const openVideo = page.getByRole('link', { name: '動画を開く' });
  const saved = () => onServer(server, 'ダンベルフライ').video_url;
  await expect(openVideo).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'YouTube で検索' })).toHaveAttribute('href', `https://www.youtube.com/results?search_query=${encodeURIComponent('ダンベルフライ やり方')}`);

  await link.fill('javascript:alert(1)');
  await link.press('Enter');
  await expect(page.getByRole('alert')).toContainText('http:// か https:// で始まる');
  await expect(link).toHaveValue('javascript:alert(1)'); // 書いた字は消さない
  await expect(openVideo).toHaveCount(0);
  // リンクがだめでも、メモは保存できる
  await page.getByLabel('やり方のメモ').fill('メモは別に保存');
  await page.getByLabel('やり方のメモ').blur();
  await expect.poll(() => onServer(server, 'ダンベルフライ').notes).toBe('メモは別に保存');
  expect(saved()).toBe(null);

  await link.fill(' youtu.be/abc ');
  await link.press('Enter');
  await expect.poll(saved).toBe('https://youtu.be/abc');
  await expect(link).toHaveValue('https://youtu.be/abc');
  await expect(openVideo).toHaveAttribute('href', 'https://youtu.be/abc');
  for (const a of [openVideo, page.getByRole('link', { name: 'YouTube で検索' })]) {
    await expect(a).toHaveAttribute('target', '_blank');
    await expect(a).toHaveAttribute('rel', 'noopener noreferrer');
  }
  await link.fill('だめな リンク');
  await page.goBack(); // 書きかけのまま閉じたら、保存していないことを伝える
  await expect(page.getByText(/保存していません/)).toBeVisible();
  expect(saved()).toBe('https://youtu.be/abc');
  await expectPages(page, ['設定', '種目の管理']);
  await row(page, 'ダンベルフライ').getByRole('button').click();
  await link.fill('');
  await link.press('Enter');
  await expect.poll(saved).toBe(null);
  await expect(openVideo).toHaveCount(0);
});

test('刻みとレスト: 種目のページで決めると、数字が変わる', async ({ page }) => {
  await open(page);
  await openExercise(page, 'ベンチプレス');
  await page.getByRole('button', { name: /^重さの刻み/ }).click();
  await expectTidy(page);
  await page.locator('.sheet').getByRole('button', { name: '1.25kg' }).click();
  await page.goBack();
  await expect(page.getByRole('button', { name: /^重さの刻み/ })).toContainText('1.25kg自分で決めた値');
  await page.getByRole('button', { name: /^レスト/ }).click();
  await page.locator('.sheet').getByRole('button', { name: '3分' }).click();
  await page.goBack();
  await expect(page.locator('.sheet')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^レスト/ })).toContainText('3分この種目だけの長さ');
  expect(await page.evaluate(() => [localStorage.getItem('gym:step-by-ex'), localStorage.getItem('gym:rest-by-ex')].map(JSON.parse))).toEqual([{ ベンチプレス: 1.25 }, { ベンチプレス: 180 }]);
});

test('圏外で変えても、端末に残り、つながったら送る', async ({ page, server }) => {
  await open(page);
  await openExercise(page, 'ダンベルフライ');
  server.offline = true;
  await page.getByLabel('やり方のメモ').fill('圏外で書いた');
  await page.getByLabel('やり方のメモ').blur();
  await expect(page.getByText('保存しました')).toBeVisible();
  await expect.poll(async () => (await stored(page, 'outbox')).length).toBe(1);
  await page.reload();
  await openExercise(page, 'ダンベルフライ');
  await expect(page.getByLabel('やり方のメモ')).toHaveValue('圏外で書いた');
  server.offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => onServer(server, 'ダンベルフライ').notes).toBe('圏外で書いた');
});

test('開いている間に、別の端末で消された種目は、案内を出す', async ({ page, server }) => {
  await open(page);
  await openExercise(page, 'レッグカール');
  server.editElsewhere('gym_exercises', onServer(server, 'レッグカール').id, { deleted_at: '2026-11-12T10:00:00Z' });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText('この種目は、一覧にありません')).toBeVisible();
  await page.locator('.page').last().getByRole('button', { name: 'もどる' }).last().click();
  await expectPages(page, ['設定', '種目の管理']);
});

test('種目が1つもないときは、選んで始められる', async ({ page, server }) => {
  server.tables = { gym_exercises: [], gym_workouts: [], gym_sets: [] };
  await open(page);
  await openList(page);
  await expect(page.getByText('種目がまだありません')).toBeVisible();
  await expect(page.getByRole('button', { name: '編集' })).toHaveCount(0);
  await page.getByRole('button', { name: '種目を足す' }).click();
  await page.locator('.sheet').getByRole('button', { name: 'ベンチプレス', exact: true }).click();
  await page.locator('.sheet').getByRole('button', { name: '懸垂', exact: true }).click();
  await page.getByRole('button', { name: '2種目を足す' }).click();
  await expect.poll(() => orderOnServer(server)).toEqual(['ベンチプレス', '懸垂']);
});

test.describe('幅の違う iPhone と、長い名前', () => {
  for (const [width, height] of [[320, 568], [360, 640], [375, 667], [430, 932]]) {
    test(`${width}×${height} で、はみ出さない`, async ({ page, server }) => {
      const long = 'ワンハンドダンベルロウ（ベンチに手をついて）';
      server.tables.gym_exercises = server.tables.gym_exercises.map(e => (e.name === 'ベンチプレス' ? { ...e, name: long, secondary_muscles: ['lats', 'upper_back', 'biceps', 'triceps', 'hamstrings'] } : e));
      server.tables.gym_sets = server.tables.gym_sets.map(s => (Number(s.kg) === 62.5 ? { ...s, kg: 122.5 } : s));
      await page.setViewportSize({ width, height });
      await open(page);
      await openList(page);
      await expectTidy(page);
      const names = page.locator('.sort-list .row-sub > span');
      expect(await names.count()).toBeGreaterThan(20);
      expect(await names.evaluateAll(els => els.filter(el => el.getClientRects().length > 1).map(el => el.textContent))).toEqual([]); // 部位の名前の途中で折れない
      await page.getByRole('button', { name: '編集' }).click();
      await expectTidy(page);
      await page.getByRole('button', { name: '完了' }).click();
      await page.locator('.sort-list button').first().click();
      const body = page.locator('.page-body').last();
      await expectTidy(page);
      await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await expectTidy(page);
      await body.evaluate(el => { el.scrollTop = 0; });
      await page.getByRole('button', { name: /^部位を変える/ }).click();
      await expectTidy(page);
    });
  }
});

test.describe('パソコン', () => {
  test.use({ isMobile: false, hasTouch: false, viewport: { width: 1280, height: 800 } });
  test('「動画のリンク」の欄を押しても、画面が動かない', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: '設定' }).first().click();
    await page.getByRole('button', { name: /種目の管理/ }).click();
    await page.locator('.sort-list').getByRole('button', { name: /^バーベルスクワット/ }).click();
    const link = page.getByLabel('動画のリンク');
    await link.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    const y = (await link.boundingBox()).y;
    await link.click();
    await expect(link).toBeFocused();
    await page.waitForTimeout(300);
    expect((await link.boundingBox()).y).toBe(y);
  });
});
