// AvatarView の動きを、ブラウザで確かめる（用意できた・失われた・裏に回った・使えない・作って捨てる）。
//   node tools/avatar/view-test.mjs
// 前半は avatar.ts を偽物に差し替えて、呼ばれ方を見る。後半は本物の3Dで、WebGL の文脈が増え続けないことを見る
import assert from 'node:assert/strict';
import { openTools } from './browser.mjs';

const FAKE = `
export async function createAvatar(box, options) {
  const canvas = document.createElement('canvas'), calls = [], me = { options, calls, disposed: 0, canvas };
  (window.made ??= []).push(me);
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  const note = name => (...args) => { calls.push([name, ...args]); };
  const avatar = { setLevels: note('setLevels'), turnTo: note('turnTo'), select: note('select'), flash: note('flash'), resize() {}, pause: note('pause'), resume: note('resume'),
    anchor: (m, hand) => ({ x: hand === 'left' ? 150 : 240, y: 200, visible: true }), dispose() { me.disposed++; canvas.remove(); } };
  me.lose = () => { me.dead = true; options.onLost(); };
  if (window.fakeFails) { options.onLost(); return avatar; }
  box.append(canvas);
  requestAnimationFrame(() => { if (!me.disposed) options.onMove?.(); });
  return avatar;
}`;

const tools = await openTools(), { browser } = tools;
let failed = 0;
async function check(name, run, { query = '', fake = true, setup } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  if (fake) await page.route(url => url.pathname.endsWith('/src/avatar/avatar.ts'), route => route.fulfill({ contentType: 'text/javascript', body: FAKE }));
  await setup?.(page);
  try {
    await page.goto(tools.url(`view.html?${query}`));
    await page.waitForFunction(() => window.view);
    const set = (s) => page.evaluate(v => window.view.set(v), s);
    // 静止画が見えているか（true）、3Dに替わったか（false）
    const still = () => page.evaluate(() => { const img = document.querySelector('img[src*="still-front"]'); return img.checkVisibility({ visibilityProperty: true }) && getComputedStyle(document.querySelector('canvas')?.parentElement ?? document.body).opacity !== '1' || !document.querySelector('canvas'); });
    await run({ page, set, still, live: () => page.waitForFunction(() => { const c = document.querySelector('canvas'); return c && getComputedStyle(c.parentElement).opacity === '1'; }, null, { timeout: 5000 }) });
    assert.deepEqual(errors, [], '例外が出ない');
    console.log(`✔ ${name}`);
  } catch (e) { failed++; console.log(`✖ ${name}\n  ${e.message}`); }
  await context.close();
}
const calls = (page, i, name) => page.evaluate(([n, w]) => window.made[n].calls.filter(c => c[0] === w), [i, name]);

await check('用意できたら、いまの向き・濃さ・選択を渡してから、3Dに替える', async ({ page, set, still, live }) => {
  await set({ side: 'back', selected: 'lats' });
  assert.equal(await still(), true);
  await live();
  assert.deepEqual(await calls(page, 0, 'turnTo'), [['turnTo', 'back', true]]);
  assert.equal((await calls(page, 0, 'setLevels'))[0][3], true, '最初の濃さは一瞬で');
  assert.deepEqual((await calls(page, 0, 'select')).at(-1), ['select', 'lats']);
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => document.querySelector('img[src*="still-"]').checkVisibility({ visibilityProperty: true })), false, '静止画は隠れる');
  await set({ side: 'front', flash: { muscles: ['chest'], key: 1 } });
  await page.waitForTimeout(50);
  assert.deepEqual((await calls(page, 0, 'turnTo')).at(-1), ['turnTo', 'front']);
  assert.deepEqual(await calls(page, 0, 'flash'), [['flash', ['chest']]]);
  assert.equal(await page.evaluate(() => window.made.length), 1);
});

await check('回り始めたら数字を消し、止まったら出す。指で回したら onSide を呼ぶ', async ({ page, live }) => {
  await live();
  const shown = () => page.evaluate(() => document.querySelector('[data-text]').parentElement.parentElement.style.opacity);
  assert.equal(await shown(), '1');
  await page.evaluate(() => window.made[0].options.onTurnStart());
  await page.waitForTimeout(50); assert.equal(await shown(), '0');
  await page.evaluate(() => { window.made[0].options.onHead('back'); window.made[0].options.onSettle('back'); });
  await page.waitForTimeout(50);
  assert.deepEqual(await page.evaluate(() => window.view.events), ['side back']);
  await page.evaluate(() => window.view.set({ labels: [{ muscle: 'lats', title: '広背筋', value: '35', unit: '%' }] }));
  await page.waitForTimeout(50); assert.equal(await shown(), '1');
});

await check('途中で失われたら、すぐ静止画に戻し、1回だけ作り直す', async ({ page, still, live }) => {
  await live();
  await page.evaluate(() => window.made[0].lose());
  assert.equal(await still(), true);
  assert.equal(await page.evaluate(() => window.made[0].disposed > 0), true);
  await page.waitForFunction(() => window.made.length === 2); await live();
  await page.evaluate(() => window.made[1].lose());
  await page.waitForTimeout(1500);
  assert.equal(await still(), true);
  assert.equal(await page.evaluate(() => window.made.length), 2);
});

await check('アプリが裏に回った・画面の外に出たら pause、戻ったら resume', async ({ page, live }) => {
  await live();
  const last = () => page.evaluate(() => window.made[0].calls.filter(c => /pause|resume/.test(c[0])).at(-1)[0]);
  const hide = on => page.evaluate(v => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, on);
  await hide(true); assert.equal(await last(), 'pause');
  await hide(false); assert.equal(await last(), 'resume');
  await page.evaluate(() => { document.querySelector('.stage').style.transform = 'translateY(3000px)'; }); await page.waitForTimeout(150);
  assert.equal(await last(), 'pause');
  await page.evaluate(() => { document.querySelector('.stage').style.transform = ''; }); await page.waitForTimeout(150);
  assert.equal(await last(), 'resume');
});

const works = async ({ page, set, still }) => {
  await page.waitForTimeout(900);
  assert.equal(await still(), true);
  await page.touchscreen.tap(160, 200);
  assert.deepEqual(await page.evaluate(() => window.view.events), ['pick chest']);
  await page.mouse.move(150, 500); await page.mouse.down(); await page.mouse.move(230, 505, { steps: 6 }); await page.mouse.up();
  assert.deepEqual(await page.evaluate(() => window.view.events), ['pick chest', 'side back'], '横に払うと裏返る。払ったときは、部位を押したことにしない');
  await page.waitForTimeout(700);
  await set({ labels: [{ muscle: 'lats', title: '広背筋', value: '35', unit: '%' }] });
  assert.equal(await page.evaluate(() => document.querySelector('[data-text]').parentElement.parentElement.style.opacity), '1');
};
await check('3Dが使えない: 静止画のまま、部位を押せて、向きも変えられる', works, { setup: page => page.addInitScript(() => { window.fakeFails = true; }) });
await check('3Dのファイルが読めない: 同じく静止画のまま', works, { fake: false, setup: page => page.route(url => url.pathname.endsWith('/src/avatar/avatar.ts'), route => route.abort()) });
await check('WebGL2 がない（本物の3D）: 同じく静止画のまま', works, { fake: false, setup: page => page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return /webgl/.test(kind) ? null : get.call(this, kind, ...a); }; }) });
await check('見た目のプログラムが動かない端末（本物の3D）: 同じく静止画のまま', works, { fake: false, setup: page => page.addInitScript(() => { const get = WebGL2RenderingContext.prototype.getProgramParameter; WebGL2RenderingContext.prototype.getProgramParameter = function (p, k) { return k === this.LINK_STATUS ? false : get.call(this, p, k); }; }) });

await check('StrictMode で、出したり消したりしても、作ったものは全部捨てる', async ({ page, set, live }) => {
  for (let i = 0; i < 8; i++) { await set({ shown: false }); await page.waitForTimeout(i % 3 ? 30 : 500); await set({ shown: true }); await page.waitForTimeout(i % 2 ? 420 : 60); }
  await live();
  const left = await page.evaluate(() => ({ made: window.made.length, alive: window.made.filter(m => !m.disposed).length, canvas: document.querySelectorAll('canvas').length }));
  assert.ok(left.made > 1); assert.equal(left.alive, 1); assert.equal(left.canvas, 1);
}, { query: 'strict' });

const count = page => page.addInitScript(() => {
  window.contexts = [];
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (...a) { const c = get.apply(this, a); if (c && 'isContextLost' in c && !window.contexts.includes(c)) window.contexts.push(c); return c; };
});
await check('本物の3Dで12回出し入れしても、生きている WebGL は1つ。途中で失われても1回は戻る', async ({ page, set, still, live }) => {
  await live();
  for (let i = 0; i < 12; i++) { await set({ shown: false }); await page.waitForTimeout(60); await set({ shown: true }); await live(); }
  const alive = () => page.evaluate(() => ({ all: window.contexts.length, alive: window.contexts.filter(c => !c.isContextLost()).length, canvas: document.querySelectorAll('canvas').length }));
  const now = await alive();
  assert.ok(now.all >= 13); assert.equal(now.alive, 1); assert.equal(now.canvas, 1);
  await page.evaluate(() => window.contexts.at(-1).getExtension('WEBGL_lose_context').loseContext());
  await page.waitForTimeout(100); assert.equal(await still(), true);
  await live(); assert.equal((await alive()).alive, 1);
}, { query: 'strict', fake: false, setup: count });

await tools.close();
if (failed) process.exitCode = 1;
