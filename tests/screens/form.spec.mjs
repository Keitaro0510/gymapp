// フォームを見る画面と、3つの入口（今日のメニュー・記録・種目のページ）。
// CI の機械には GPU がなく、3D は出ない（静止画の体と「もう一度」）。どちらでも通るように書く。
// 操作（止める・ゆっくり・なぞる）は form.dev.spec.mjs、本物の3Dの動きは tools/forms/page-test.mjs（手元だけ）
import { test, expect, expectTidy, goTab, open } from './app.mjs';

const GPU = !process.env.CI && process.env.SCREENS_GPU !== 'off';
const SQUAT = 'バーベルスクワット', SWING = 'ケトルベルスイング'; // スクワットは動きがある。スイングは、部位も動きもない
const NO_3D = '体の動きを出せません';

const form = page => page.getByRole('dialog', { name: /./ }).filter({ has: page.locator('.form-stage') });
const button = (page, name) => page.getByRole('button', { name, exact: true });
/** 体が動き出すまで（GPU がなければ、静止画になるまで）待つ */
const settled = page => expect(page.locator(GPU ? '.form-stage.live' : '.form-stage.lost')).toBeVisible({ timeout: 20_000 });
/** 記録の画面で種目を選び、「フォーム」を押す */
async function openForm(page, ex) {
  await goTab(page, 'log');
  await expect(page.locator('.log-name, .log-pick').first()).toBeVisible();
  if (await page.locator('.log-name').count()) await page.locator('.log-name').click(); // もう種目を選んである
  await page.locator('.log-pick').filter({ hasText: ex }).last().click();
  await button(page, `${ex}のフォームを見る`).click();
  await expect(form(page)).toBeVisible();
}
const chosen = page => page.evaluate(() => JSON.parse(localStorage.getItem('gym:form-by-ex') ?? '{}'));
const sheet = page => page.locator('.sheet').last();

test('3つの入口から開き、「もどる」と、端からの「戻る」で閉じる', async ({ page }) => {
  await open(page);
  await button(page, 'メニューを組む').click();
  await sheet(page).getByRole('button', { name: `${SQUAT}のフォームを見る` }).click();
  await expect(form(page)).toHaveAccessibleName(SQUAT);
  await button(page, 'もどる').click();
  await expect(form(page)).toHaveCount(0);
  await expect(sheet(page).getByText(SQUAT)).toBeVisible(); // 開く前のメニューにもどる

  await page.goBack();
  await openForm(page, SQUAT);
  await page.goBack();
  await expect(form(page)).toHaveCount(0);
  await expect(button(page, 'セットを記録')).toBeVisible();

  await button(page, '設定').click();
  await page.getByRole('button', { name: /種目の管理/ }).click();
  await page.locator('.sort-list').getByRole('button', { name: new RegExp(`^${SQUAT}`) }).click();
  await button(page, `${SQUAT}のフォームを見る`).click();
  await expect(form(page)).toBeVisible();
});

test('使う部位・コツ・間違いが、待たずに読める。体を回す所と、縦に送る所は別', async ({ page }) => {
  await open(page);
  await page.route(/form-body-.*\.glb/, () => { /* いつまでも届かない */ });
  await openForm(page, SQUAT);
  await expect(form(page).getByText('大腿四頭筋')).toBeVisible();
  await expect(form(page).getByRole('listitem')).toHaveText([/足の真ん中に体重を乗せる/, /つま先と同じ向きに膝を出す/, /胸を張ったまま、床を押して立つ/, /膝が内側に入る/, /腰が丸まる/]);
  await expect(page.locator('.form-stage.wait .form-still')).toBeVisible(); // 真っ白にしない
  await expect(form(page).getByRole('status')).toHaveText('動きを読んでいます');
  await expect(page.locator('.form-ctrl')).toHaveJSProperty('inert', true); // 体が来る前に押しても、始めの姿勢で止まったままにならない
  await expectTidy(page);
  const stage = await page.locator('.form-stage').boundingBox(), text = await page.locator('.form-text').boundingBox();
  expect(stage.height / 844).toBeGreaterThan(0.55);
  expect(text.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1);
  await page.locator('.form-text').hover(); await page.mouse.wheel(0, 400);
  await expect.poll(() => page.locator('.form-text').evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  expect((await page.locator('.form-stage').boundingBox()).y).toBe(stage.y); // 読んでいる間も、体は見えている
});

test('やり方のメモと動画。メモは種目のページで書き、もどれる。行き来しても画面が積み重ならない', async ({ page, server }) => {
  Object.assign(server.tables.gym_exercises.find(e => e.name === SQUAT), { notes: '足幅は肩幅より少し広く。\nベルトは4つ目の穴。', video_url: 'https://example.com/squat' });
  await open(page);
  await openForm(page, SQUAT);
  await expect(form(page).getByRole('link', { name: '動画を開く' })).toHaveAttribute('href', 'https://example.com/squat');
  await expect(form(page).getByRole('link', { name: 'YouTube で検索' })).toHaveAttribute('href', /youtube\.com\/results\?search_query=%E3%83%90/);
  for (const link of await form(page).getByRole('link').all()) await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await form(page).getByRole('button', { name: /^やり方のメモ.*ベルトは4つ目の穴/s }).click(); // 種目のページと、同じ名前
  await expect(page.getByLabel('やり方のメモ')).toHaveValue(/足幅は肩幅/);
  await button(page, `${SQUAT}のフォームを見る`).click(); // すぐ下のフォームへ、もどる
  await expect(page.getByLabel('やり方のメモ')).toHaveCount(0);
  await expect(form(page)).toHaveCount(1);
  await page.goBack();
  await expect(form(page)).toHaveCount(0);
  await expect(button(page, 'セットを記録')).toBeVisible();
});

test('動きがない種目: 近い動きを選ぶと覚える。別の動きに変える・はずすこともできる', async ({ page }) => {
  await open(page);
  await openForm(page, SWING);
  await expect(form(page).getByText('この種目の動きは、まだありません')).toBeVisible();
  await expect(form(page).getByRole('link', { name: 'YouTube で検索' })).toBeVisible();
  await expect(form(page).locator('.btn-go')).toHaveCount(1); // だいだいのボタンは1つ
  await expectTidy(page);
  await button(page, '近い動きを選ぶ').click();
  await expectTidy(page);
  await sheet(page).getByRole('button', { name: SQUAT }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(form(page).getByText(`近い動き　${SQUAT}`)).toBeVisible();
  await expect(form(page).getByText('足の真ん中に体重を乗せる')).toBeVisible();
  expect(await chosen(page)).toEqual({ [SWING]: 'squat' });

  await page.reload(); // 端末に覚えている
  await openForm(page, SWING);
  await expect(form(page).getByText(`近い動き　${SQUAT}`)).toBeVisible();
  await form(page).getByRole('button', { name: /別の動きにする/ }).click();
  await expect(sheet(page).getByRole('button', { name: SQUAT })).toHaveAttribute('aria-pressed', 'true');
  await expectTidy(page);
  await button(page, '選んだ動きをはずす').click();
  await expect(form(page).getByText('この種目の動きは、まだありません')).toBeVisible();
  expect(await chosen(page)).toEqual({});
});

test('名前から決まった動きも、違うと思ったら変えられる。「戻る」は、選ぶシートだけを閉じる', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gym:form-by-ex', JSON.stringify({ バーベルスクワット: 'もうない動き' })));
  await open(page);
  await openForm(page, SQUAT); // 選んだ動きがなくなっていたら、名前から決める
  await expect(form(page).getByText('大腿四頭筋')).toBeVisible();
  await form(page).getByRole('button', { name: /別の動きにする/ }).click();
  await expect(sheet(page).getByRole('button', { name: SQUAT })).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet(page).getByRole('button', { name: /もどす|はずす/ })).toHaveCount(0); // 名前のとおりの動きなら、もどす先はない
  await page.goBack();
  await expect(sheet(page)).toHaveCount(0);
  await expect(form(page)).toBeVisible();
});

test.describe('ジムで圏外になったとき', () => {
  test.use({ serviceWorkers: 'allow' });
  test('どれか1つの種目を1度開いておけば、圏外でも、別の種目の動きが見られる', async ({ page, context, server }) => {
    await open(page);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 15_000 }).toBe(true);
    await page.reload(); // ここから先の通信は、Service Worker が端末に残す
    await openForm(page, SQUAT);
    await settled(page);
    const kept = () => page.evaluate(async () => (await (await caches.open('gymapp-heavy')).keys()).filter(r => /form-body|avatar3d/.test(r.url)).length);
    await expect.poll(kept).toBe(2);
    server.offline = true;
    await context.setOffline(true);
    await page.reload();
    await openForm(page, 'ベンチプレス');
    await settled(page); // GPU があれば、体が動いている
  });
});

test.describe('圏外と、3D が使えないとき', () => {
  test('圏外で初めて開いた: コツとメモは使えて、つながったら「もう一度」で読める', async ({ page, context, server }) => {
    await open(page);
    server.offline = true;
    await context.setOffline(true);
    await openForm(page, SQUAT);
    await expect(form(page).getByRole('status')).toContainText('圏外で、動きを読めません');
    await expect(form(page).getByText('つま先と同じ向きに膝を出す')).toBeVisible();
    await expectTidy(page);
    server.offline = false;
    await context.setOffline(false);
    await button(page, 'もう一度').click();
    await settled(page);
  });

  for (const [name, setup, next = 'もう一度'] of [
    ['3D の道具が読めない', page => page.route(/avatar3d-.*\.js/, r => r.abort()), '読み込み直す'],
    ['動きが読めない', page => page.route(/moves-.*\.js/, r => r.abort()), '読み込み直す'],
    ['体のデータが壊れている', page => page.route(/form-body-.*\.glb/, r => r.fulfill({ body: 'こわれたデータ' }))],
    ['WebGL2 がない', page => page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return kind === 'webgl2' ? null : get.call(this, kind, ...a); }; })],
  ]) test(`${name}: 静止画の体と、「もう一度」。画面は落ちない`, async ({ page }) => {
    await setup(page);
    await open(page);
    await openForm(page, SQUAT);
    await expect(form(page).getByRole('status')).toContainText(NO_3D);
    await expect(page.locator('.form-still')).toBeVisible();
    await expect(form(page).getByRole('link', { name: 'YouTube で検索' })).toBeVisible();
    await button(page, 'もう一度').click();
    await expect(page.locator('.form-stage.wait')).toBeVisible(); // 押したら、すぐ読みに行く
    await expect(form(page).getByRole('status')).toContainText(NO_3D);
    await expect(button(page, next)).toBeVisible(); // ファイルが続けて読めないときだけ、読み込み直してもらう
  });

  test('開いたまま新しい版に替わって、前の版のファイルがない: 「読み込み直す」を押すと、使える', async ({ page }) => {
    const gone = /player-.*\.js/;
    await open(page);
    await page.route(gone, r => r.abort());
    await openForm(page, SQUAT);
    await button(page, 'もう一度').click();
    await expect(button(page, '読み込み直す')).toBeVisible();
    await page.unroute(gone);
    await button(page, '読み込み直す').click();
    await openForm(page, SQUAT);
    await settled(page);
  });
});

for (const [name, size] of [['せまい', { width: 360, height: 740 }], ['ふつう', { width: 390, height: 844 }], ['広い', { width: 430, height: 932 }], ['背の低い', { width: 375, height: 667 }]]) {
  test(`${name}画面（${size.width}×${size.height}）で崩れない。長い種目名でも`, async ({ page, server }) => {
    const long = 'インクラインダンベルフライ（片手ずつ・ゆっくり下ろす）';
    server.tables.gym_exercises.find(e => e.name === SWING).name = long;
    await page.setViewportSize(size);
    await page.addInitScript(ex => localStorage.setItem('gym:form-by-ex', JSON.stringify({ [ex]: 'squat' })), long);
    await open(page);
    for (const ex of [SQUAT, long]) {
      await openForm(page, ex);
      await settled(page);
      await expectTidy(page);
      // 名前・体・操作が、重ならずに縦に並ぶ
      const boxes = await page.evaluate(() => ['.form-head', '.form-room', '.form-ctrl, .form-lost', '.form-text'].map(s => { const b = document.querySelector(s).getBoundingClientRect(); return [b.top, b.bottom]; }));
      for (let i = 1; i < boxes.length; i++) expect(boxes[i][0], `${i} 番目`).toBeGreaterThanOrEqual(boxes[i - 1][1] - 1);
      expect(boxes[1][1] - boxes[1][0], '体を見せる高さ').toBeGreaterThan(size.height * (ex === SQUAT ? 0.38 : 0.3));
      // 名前は切れない
      expect(await page.locator('.form-head .title').evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth)).toBe(true);
      await page.goBack();
      await expect(form(page)).toHaveCount(0);
    }
  });
}

test('横向き（844×390）: 体を左・文を右に並べ、体が小さくなりすぎない', async ({ page }) => {
  await open(page);
  await openForm(page, 'ベンチプレス'); // メモも動画もある種目
  await page.setViewportSize({ width: 844, height: 390 });
  await settled(page);
  await expectTidy(page);
  const [room, text] = await Promise.all(['.form-room', '.form-text'].map(s => page.locator(s).boundingBox()));
  expect(room.height).toBeGreaterThan(200);
  expect(text.x).toBeGreaterThanOrEqual(room.x + room.width - 1);
});
