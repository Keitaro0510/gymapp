// フォームを見る画面の操作と、3D の作り方・片付け方。3D を動かす所（src/forms/player.ts）を偽物に差し替えて、呼ばれ方を見る。
// GPU がいらないので、CI でも通る（本物の3Dは tools/forms/page-test.mjs）
import { test, expect, expectTidy, open } from './app.mjs';

const EX = 'バーベルスクワット';
const FAKE = `
export async function createPlayer(box, move, o) {
  const canvas = document.createElement('canvas'), me = { move: move.info.id, options: o, calls: [], entered: 0, disposed: 0 };
  (window.made ??= []).push(me);
  if (window.broken) { o.onLost(); }
  box.append(canvas);
  const note = name => (...a) => { me.calls.push([name, ...a].join(' ')); };
  o.onBeat(0, 0.4, 0, 0);
  return { words: '始めは、膝を伸ばす。終わりは、膝を深く曲げる', enter() { me.entered++; }, play: note('play'), seek(u) { note('seek')(Number(u.toFixed(2))); o.onBeat(u, 0.6, u < 0.1 ? 0 : u > 0.9 ? 2 : 1, 0); }, pause: note('pause'), resume: note('resume'), dispose() { me.disposed++; canvas.remove(); } };
}`;

test.beforeEach(async ({ page }) => { await page.route(/\/src\/forms\/player\.ts/, r => r.fulfill({ contentType: 'text/javascript', body: FAKE })); });

const button = (page, name) => page.getByRole('button', { name, exact: true });
const nav = (page, name, ...args) => page.evaluate(([n, a]) => import('/src/navigation.ts').then(m => { m[n](...a); }), [name, args]);
const openForm = page => nav(page, 'openOverlay', { kind: 'form', ex: EX });
const live = page => expect(page.locator('.form-stage.live')).toBeVisible({ timeout: 20_000 }); // GPU のない機械では、開発サーバーの1回目がとても遅い
/** i 番目に作った3Dに届いた操作（作ったあとの分だけを見るときは from） */
const calls = (page, from = 0, i = -1) => page.evaluate(([f, n]) => window.made.at(n).calls.slice(f), [from, i]);
const alive = page => page.evaluate(() => window.made.filter(m => !m.disposed).length);

test('止める・動かす・ゆっくり・なぞる', async ({ page }) => {
  await open(page);
  await openForm(page);
  await live(page);
  expect(await calls(page)).toEqual(['play 1']); // 開いたら、もう動いている
  await button(page, 'ゆっくり').click();
  await expect(button(page, 'ゆっくり')).toHaveAttribute('aria-pressed', 'true');
  await button(page, '止める').click();
  await button(page, 'ゆっくり').click(); // 止めている間は、速さだけ変わって、動き出さない
  await button(page, '動かす').click();
  expect(await calls(page, 1)).toEqual(['play 0.5', 'play 0', 'play 1']);
  await expectTidy(page);

  const rail = await page.locator('.form-rail').boundingBox(), y = rail.y + rail.height / 2;
  await page.touchscreen.tap(rail.x + rail.width - 14, rail.y + 50); // 「終わり」の字を押すと、ぴったり終わりの姿勢
  await expect(button(page, '動かす')).toBeVisible();
  await page.touchscreen.tap(rail.x + 14, rail.y + 50);
  expect(await calls(page, 4)).toEqual(['seek 1', 'seek 0']);
  await page.mouse.move(rail.x + rail.width / 2, y); await page.mouse.down(); await page.mouse.move(rail.x + rail.width * 0.7, y, { steps: 3 }); await page.mouse.up();
  const drag = (await calls(page, 6)).map(c => Number(c.split(' ')[1]));
  expect(drag[0]).toBeCloseTo(0.5, 1); expect(drag.at(-1)).toBeGreaterThan(0.65);
  // 「終わり」の字の左の端を押しても、押した指が少しずれても、ぴったり終わりの姿勢
  const word = await page.locator('.form-rail span').last().boundingBox(), before = (await calls(page)).length;
  await page.mouse.move(word.x + 3, word.y + 8); await page.mouse.down(); await page.mouse.move(word.x - 1, word.y + 9, { steps: 2 }); await page.mouse.up();
  expect(await calls(page, before)).toEqual(['seek 1']);
  await expect(page.locator('.form-text')).toHaveJSProperty('scrollTop', 0);
});

test('読み上げ: 体の絵に、種目名と、始めと終わりの姿勢。つまみは矢印のキーで動く', async ({ page }) => {
  await open(page);
  await openForm(page);
  await live(page);
  await expect(page.getByRole('img', { name: 'バーベルスクワットの動き。始めは、膝を伸ばす。終わりは、膝を深く曲げる' })).toBeVisible();
  const slider = page.getByRole('slider', { name: /動きの位置/ });
  await slider.focus(); await slider.press('End'); await slider.press('ArrowLeft');
  expect(await calls(page, 1)).toEqual(['seek 1', 'seek 0.9']);
  await expect(slider).toHaveValue('90');
});

test('上に何か重なったら止め、どけたら動かす。閉じたら片付ける', async ({ page }) => {
  await open(page);
  await openForm(page);
  await live(page);
  await page.getByRole('button', { name: /別の動きにする/ }).click();
  await expect.poll(() => calls(page, 1)).toEqual(['pause']);
  await page.goBack();
  await expect.poll(() => calls(page, 1)).toEqual(['pause', 'resume']);
  await nav(page, 'openOverlay', { kind: 'settings' });
  await expect.poll(() => calls(page, 1)).toEqual(['pause', 'resume', 'pause']);
  await page.goBack();
  await expect.poll(() => calls(page, 1)).toEqual(['pause', 'resume', 'pause', 'resume']);
  await page.getByRole('dialog', { name: EX }).getByRole('button', { name: 'もどる' }).click();
  await expect(page.locator('.form-stage')).toHaveCount(0);
  expect(await alive(page)).toBe(0);
});

test('何度開け閉めしても、残る3Dはない（読んでいる途中で閉じても）', async ({ page }) => {
  await open(page);
  for (let i = 0; i < 12; i++) {
    await openForm(page);
    if (i % 3) await live(page); else await page.waitForTimeout(i * 40);
    await nav(page, 'closeOverlay');
    if (i % 2) await expect(page.locator('.form-stage')).toHaveCount(0);
  }
  await expect(page.locator('.form-stage')).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.made.length)).toBeGreaterThan(6);
  expect(await alive(page)).toBe(0);
  await expect(page.locator('.form-canvas canvas')).toHaveCount(0);
});

test('体がいましていることに合うコツが光る', async ({ page }) => {
  await open(page);
  const on = page.locator('.form-cues .on');
  const beat = (u, step) => page.evaluate(([a, b]) => window.made.at(-1).options.onBeat(a, 0.6, b, 0), [u, step]);
  await openForm(page);
  await expect(on).toHaveCount(0); // 体が来るまでは、どれも光らせない
  await live(page);
  // 始め・しゃがむ・いちばん下・立つ
  for (const [u, step, text] of [[0, 0, '足の真ん中に体重を乗せる'], [0.5, 1, 'つま先と同じ向きに膝を出す'], [1, 2, 'つま先と同じ向きに膝を出す'], [0.5, 3, '胸を張ったまま、床を押して立つ'], [0, 0, '足の真ん中に体重を乗せる']]) {
    await beat(u, step);
    await expect(on).toHaveCount(1); await expect(on).toContainText(text);
  }
  // 「終わり」を押すと、終わりの姿勢のコツ
  const rail = await page.locator('.form-rail').boundingBox();
  await page.touchscreen.tap(rail.x + rail.width - 14, rail.y + 50);
  await expect(on).toContainText('つま先と同じ向きに膝を出す');
  await nav(page, 'closeOverlay');
  await expect(page.locator('.form-stage')).toHaveCount(0);

  await nav(page, 'openOverlay', { kind: 'form', ex: 'オーバーヘッドプレス' });
  await live(page);
  for (const [u, step, text] of [[0.5, 1, 'あごを引いて、バーをまっすぐ上へ'], [1, 2, '頭を腕の間に入れ、ゆっくり下ろす'], [0.5, 3, '頭を腕の間に入れ、ゆっくり下ろす']]) {
    await beat(u, step); await expect(on).toHaveCount(1); await expect(on).toContainText(text);
  }
});

test('静止画の体が消えてから、3D の体を出す（2人が重なって見えない）', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { // それぞれがどれだけ見えているかを、毎コマ書きとめる
    const seen = window.seen = [], shown = name => { const e = document.querySelector(name), c = e && getComputedStyle(e); return c?.visibility === 'visible' ? Number(c.opacity) : 0; };
    const look = () => { seen.push([shown('.form-still'), shown('.form-canvas')]); requestAnimationFrame(look); };
    look();
  });
  await openForm(page);
  await live(page);
  await expect(page.locator('.form-canvas')).toHaveCSS('opacity', '1');
  expect(await page.evaluate(() => window.seen.filter(([still, body]) => still > 0.1 && body > 0.1).length)).toBe(0);
  expect(await page.evaluate(() => window.made.at(-1).entered)).toBe(1); // 見え始めてから、回り込む
});

test('動きを替えたら、文はいちばん上から（シートが閉じて、ボタンに読み上げの位置がもどっても、動かない）', async ({ page }) => {
  await open(page);
  await openForm(page);
  const text = page.locator('.form-text'), other = page.getByRole('button', { name: /別の動きにする/ });
  await other.click(); // 下のほうにあるので、文が送られる
  expect(await text.evaluate(el => el.scrollTop)).toBeGreaterThan(50);
  await page.locator('.sheet').last().getByRole('button', { name: 'クランチ', exact: true }).click();
  await expect(page.locator('.sheet')).toHaveCount(0);
  await expect(other).toBeFocused();
  await expect(text).toHaveJSProperty('scrollTop', 0);
});

test('途中で失われたら、自分で1回作り直す。すぐまた失われたら知らせて、「もう一度」', async ({ page }) => {
  await open(page);
  await openForm(page);
  await live(page);
  await expect(page.locator('.form-cues .on')).toHaveCount(1); // 始めのコツが光っている
  await button(page, 'ゆっくり').click();
  const lose = () => page.evaluate(() => window.made.at(-1).options.onLost());
  await lose();
  await expect(page.locator('.form-stage.wait')).toBeVisible();
  await live(page);
  expect(await calls(page)).toEqual(['play 0.5']); // 速さは、そのまま
  await lose();
  await expect(page.getByRole('status')).toContainText('体の動きを出せません');
  await expect(page.locator('.form-cues .on')).toHaveCount(0);
  expect(await alive(page)).toBe(0);
  await button(page, 'もう一度').click();
  await live(page);
  expect(await alive(page)).toBe(1);
});

test('止めている間に失われたら、止めた姿勢のまま作り直す', async ({ page }) => {
  await open(page);
  await openForm(page);
  await live(page);
  const rail = await page.locator('.form-rail').boundingBox();
  await page.touchscreen.tap(rail.x + rail.width - 14, rail.y + 50);
  await page.evaluate(() => window.made.at(-1).options.onLost());
  await expect.poll(() => page.evaluate(() => window.made.length)).toBe(2);
  await live(page);
  expect(await calls(page)).toEqual(['seek 1']);
  await expect(button(page, '動かす')).toBeVisible();
});

test('読んでいる間にシートを開いたら、作り終えてから止める（どけたときに、体が出ている）', async ({ page }) => {
  await open(page);
  await openForm(page);
  await page.getByRole('button', { name: /別の動きにする/ }).click();
  await expect.poll(() => page.evaluate(() => window.made?.at(-1).calls ?? [])).toEqual(['play 1', 'pause']);
  await page.goBack();
  await expect.poll(() => calls(page)).toEqual(['play 1', 'pause', 'resume']);
});

test('部位の名前は、聞き分けやすい言い方で読み上げる（「前部」は「全部」と聞こえる）', async ({ page }) => {
  await open(page);
  await nav(page, 'openOverlay', { kind: 'form', ex: 'オーバーヘッドプレス' });
  await expect(page.locator('.form-head .part > [aria-hidden]')).toHaveText('肩（前部）');
  await expect(page.locator('.form-head .part > .sr-only')).toHaveText('肩の前');
});

test('アプリが裏にいる間は作らず、もどったら作る', async ({ page }) => {
  await open(page);
  const hide = on => page.evaluate(v => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, on);
  await hide(true);
  await openForm(page);
  await page.waitForTimeout(900);
  expect(await page.evaluate(() => window.made?.length ?? 0)).toBe(0);
  await hide(false);
  await live(page);
});

test.describe('動きを減らす設定', () => {
  test.use({ reducedMotion: 'reduce' });
  test('自動では動かさない。始めと終わりを切り替えられて、「動かす」で動く', async ({ page }) => {
    await open(page);
    await openForm(page);
    await live(page);
    expect(await calls(page)).toEqual(['seek 0']);
    await expect(page.locator('.form-cues .on')).toContainText('足の真ん中に体重を乗せる'); // 止まった体は、始めの姿勢。そのコツが光る
    const rail = await page.locator('.form-rail').boundingBox();
    await page.touchscreen.tap(rail.x + rail.width - 14, rail.y + 50);
    await page.touchscreen.tap(rail.x + 14, rail.y + 50);
    await button(page, '動かす').click();
    expect(await calls(page, 1)).toEqual(['seek 1', 'seek 0', 'play 1']);
  });
});
