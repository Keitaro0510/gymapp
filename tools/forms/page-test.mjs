// フォームを見る画面を、本物の3Dで確かめる（GPU が要るので、手元だけで動かす。GPU のいらない確かめは tests/screens/form*.spec.mjs）。
//   node tools/forms/page-test.mjs [名前の一部]
// 動く・光る・止まる・回せる・閉じると WebGL の文脈が残らない・途中で失われても戻る・1コマの時間
import assert from 'node:assert/strict';
import { openTools } from '../avatar/browser.mjs';

const EX = 'バーベルスクワット';
const only = process.argv[2]; // 1つだけ動かすときは、名前の一部
const tools = await openTools(), { browser } = tools;
let failed = 0;

/** WebGL の文脈と、描いた回数を数え、描いた直後の絵を調べられるようにする */
function watch() {
  const probe = window.probe = { contexts: [], draws: 0, times: [], look: null, size: 0 };
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
    const c = get.call(this, kind, ...a);
    if (c && kind === 'webgl2' && !probe.contexts.includes(c)) probe.contexts.push(c);
    return c;
  };
  for (const name of ['drawElements', 'drawArrays']) {
    const draw = WebGL2RenderingContext.prototype[name];
    WebGL2RenderingContext.prototype[name] = function (...a) { probe.draws++; return draw.apply(this, a); };
  }
  const matrix = WebGL2RenderingContext.prototype.uniformMatrix4fv; // 遠近のあるカメラで、体がどれだけ大きく写るか
  WebGL2RenderingContext.prototype.uniformMatrix4fv = function (at, flip, m, ...a) { if (m[11] === -1) probe.size = m[5]; return matrix.call(this, at, flip, m, ...a); };
  const raf = window.requestAnimationFrame.bind(window), one = new Uint8Array(4);
  window.requestAnimationFrame = fn => raf(now => {
    const before = probe.draws, start = performance.now();
    fn(now);
    if (probe.draws === before) return;
    const gl = probe.contexts.at(-1);
    if (probe.timing) { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); probe.times.push(performance.now() - start); } // GPU が描き終わるまで待って測る
    const look = probe.look; probe.look = null;
    if (!look) return;
    const small = document.createElement('canvas'); small.width = 195; small.height = 258;
    const to = get.call(small, '2d'); to.drawImage(gl.canvas, 0, 0, small.width, small.height);
    look([...to.getImageData(0, 0, small.width, small.height).data]);
  });
}
const checks = [];
/** 確かめを1つ足す。alone = 時間を測るので、ほかと同時に走らせない */
const check = (name, run, { reduced = false, alone = false } = {}) => { if (!only || name.includes(only)) checks.push({ alone, start: () => start(name, run, reduced) }); };
async function start(name, run, reduced) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(watch);
  try {
    await page.goto(new URL('/demo.html?tab=log', tools.url('')).href);
    await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
    const open = async () => { await page.evaluate(ex => window.demo.openOverlay({ kind: 'form', ex }), EX); };
    const live = () => page.waitForSelector('.form-stage.live', { timeout: 15000 });
    await open(); await live();
    const note = await run({
      page, open, live,
      /** 次に描いたコマの絵（195×258 の RGBA）。描かなければ null */
      picture: () => page.evaluate(() => Promise.race([new Promise(done => { window.probe.look = done; }), new Promise(done => { setTimeout(done, 400, null); })])),
      /** ms の間に描いた回数 */
      draws: async ms => { const n = await page.evaluate(() => window.probe.draws); await page.waitForTimeout(ms); return await page.evaluate(() => window.probe.draws) - n; },
      alive: () => page.evaluate(() => window.probe.contexts.filter(c => !c.isContextLost()).length),
      /** 進み具合（0 = 始め、1 = 終わり） */
      at: () => page.evaluate(() => parseFloat(document.querySelector('.form-rail .way').style.transform.slice(11)) / 100),
      button: label => page.getByRole('button', { name: label, exact: true }),
      /** 体が動き出すまで待つ（動かなければ落ちる） */
      moving: () => page.waitForFunction(() => parseFloat(document.querySelector('.form-rail .way').style.transform.slice(11)) > 10, null, { timeout: 8000 }),
    });
    assert.deepEqual(errors, [], '例外が出ない');
    console.log(`✔ ${name}${note ? `（${note}）` : ''}`);
  } catch (e) { failed++; console.log(`✖ ${name}\n  ${e.message}`); }
  await context.close();
}
/** だいだいに光っている強さ（赤が青より強い分の合計） */
const heat = px => { let sum = 0; for (let i = 0; i < px.length; i += 4) sum += Math.max(0, px[i] - px[i + 2]); return Math.round(sum / 1000); };
const differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i + 2] - b[i + 2]) + Math.abs(a[i] - b[i]) > 40) n++; return n; };

check('くり返し動き、力を出すときに、部位が強く光る', async ({ page, picture, at }) => {
  await page.waitForTimeout(1200); // 回り込みが終わるまで
  const seen = [];
  for (let i = 0; i < 40; i++) { const px = await picture(); seen.push({ u: await at(), heat: heat(px), px }); await page.waitForTimeout(110); }
  const u = seen.map(s => s.u), hot = seen.map(s => s.heat);
  assert.ok(Math.min(...u) < 0.05 && Math.max(...u) > 0.95, `始めから終わりまで動く: ${Math.min(...u)}〜${Math.max(...u)}`);
  assert.ok(Math.max(...hot) > Math.min(...hot) * 2, `光の強さが変わる: ${Math.min(...hot)}〜${Math.max(...hot)}`);
  return `光の強さ ${Math.min(...hot)}〜${Math.max(...hot)}`;
});

check('止めると描くのも止まり、止めたまま回せる・寄れる。動かすと、また動く', async ({ page, picture, draws, at, button }) => {
  await page.waitForTimeout(1500);
  await button('止める').click(); await page.waitForTimeout(900);
  const u = await at();
  assert.equal(await draws(400), 0, '止めたら描かない');
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', [120, 300]);
  const before = await (async () => { const p = picture(); await touch('touchMove', [121, 300]); return p; })();
  for (let x = 130; x <= 280; x += 15) await touch('touchMove', [x, 300]);
  const turnedTo = await (async () => { const p = picture(); await touch('touchMove', [281, 300]); return p; })();
  await touch('touchEnd');
  assert.ok(differ(before, turnedTo) > 1500, `指で回る: ${differ(before, turnedTo)}`);
  await page.waitForTimeout(1500);
  await touch('touchStart', [150, 300], [240, 300]);
  for (let d = 0; d <= 50; d += 10) await touch('touchMove', [150 - d, 300], [240 + d, 300]);
  const close = await (async () => { const p = picture(); await touch('touchMove', [99, 300], [291, 300]); return p; })();
  await touch('touchEnd');
  assert.ok(differ(turnedTo, close) > 1500, `2本の指で寄れる: ${differ(turnedTo, close)}`);
  assert.equal(await at(), u, '回している間、姿勢は変わらない');
  await button('動かす').click(); await page.waitForTimeout(900);
  assert.notEqual(await at(), u);
});

check('2本の指: 下の指が操作の帯に乗っていても広がり、棒は動かない。いちばん広げてから何度ずらしても、大きさは変わらない', async ({ page, at, button }) => {
  await page.waitForTimeout(1500);
  await button('止める').click(); await page.waitForTimeout(900);
  const u = await at(), size = () => page.evaluate(() => window.probe.size), base = await size(), rail = await page.locator('.form-rail').boundingBox(), low = rail.y + rail.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', [190, low - 110]); await touch('touchStart', [190, low - 110], [210, low]); // 下の指は、棒の上
  for (let d = 0; d <= 100; d += 10) await touch('touchMove', [190, low - 110 - d], [210, low]);
  await touch('touchEnd'); await page.waitForTimeout(500);
  const wide = await size() / base;
  assert.ok(wide > 1.6, `広がる: ${wide.toFixed(2)}倍`);
  assert.equal(await at(), u, '棒は動かない'); assert.equal(await button('動かす').count(), 1, '止まったまま');
  await page.touchscreen.tap(rail.x + rail.width - 10, rail.y + 40); await page.waitForTimeout(300);
  assert.equal(await at(), 1, '指を離したあとは、棒に触れる');

  await touch('touchStart', [150, 280], [240, 280]);
  for (let d = 0; d <= 100; d += 10) await touch('touchMove', [150 - d, 280], [240 + d, 280]);
  await touch('touchEnd'); await page.waitForTimeout(500);
  const most = await size() / base;
  for (let i = 0; i < 3; i++) {
    await touch('touchStart', [130, 280], [230, 280]);
    for (const k of [1, -1]) for (let d = 0; d <= 60; d += 6) await touch('touchMove', [130 + d * k, 280], [230 + d * k, 280]);
    await touch('touchEnd'); await page.waitForTimeout(200);
  }
  const then = await size() / base;
  assert.ok(Math.abs(then / most - 1) < 0.005, `ずらしても同じ大きさ: ${most.toFixed(3)}倍 → ${then.toFixed(3)}倍`);
  return `下の指が帯の上で ${wide.toFixed(2)}倍。いちばん広げて ${most.toFixed(2)}倍、ずらしたあと ${then.toFixed(2)}倍`;
});

check('画面の高さが変わった瞬間も、体が消えない（iPhone は、縦に持ちかえたあとなど、高さが続けて変わることがある）', async ({ page, button }) => {
  await page.waitForTimeout(1500);
  await button('止める').click(); await page.waitForTimeout(900); // 止めている間は、ほかに描くものがない
  const filled = await page.evaluate(async () => {
    const stage = document.querySelector('.form-stage'), small = document.createElement('canvas'), out = []; small.width = 195; small.height = 258;
    const to = small.getContext('2d', { willReadFrequently: true }), gl = window.probe.contexts.at(-1);
    // アプリのあとに見張るので、アプリが大きさを合わせ終わったあと、画面に出る前の絵が見える
    const seen = new ResizeObserver(() => { to.clearRect(0, 0, 195, 258); to.drawImage(gl.canvas, 0, 0, 195, 258); const px = to.getImageData(0, 0, 195, 258).data; let n = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 20) n++; out.push(n); });
    seen.observe(stage);
    for (let i = 0; i < 24; i++) { stage.style.height = i % 2 ? '61%' : '55%'; await new Promise(done => requestAnimationFrame(done)); }
    seen.disconnect(); stage.style.height = '';
    return out.slice(1); // はじめの1回は、見張り始めたとき
  });
  assert.ok(filled.length > 15, `高さが変わった回数: ${filled.length}`);
  assert.ok(Math.min(...filled) > 1500, `どの瞬間にも体がある: ${filled.join(' ')}`);
  return `体の画素 ${Math.min(...filled)}〜${Math.max(...filled)}`;
});

check('1回の長さは、動きで決めたとおり。「ゆっくり」は半分の速さ', async ({ page, button }) => {
  /** 1回くり返す時間（秒） */
  const lap = () => page.evaluate(() => new Promise(done => {
    const way = document.querySelector('.form-rail .way'), times = []; let last = 1;
    const look = () => { const u = parseFloat(way.style.transform.slice(11)) / 100; if (last <= 0.5 && u > 0.5) times.push(performance.now()); last = u; if (times.length === 2) done((times[1] - times[0]) / 1000); else setTimeout(look, 8); };
    look();
  }));
  const { out, hold, back, rest } = await page.evaluate(ex => import('/src/forms/index.ts').then(m => m.FORM_LIST.find(f => f.label === ex).tempo), EX), set = out + hold + back + rest;
  const full = await lap(); await button('ゆっくり').click(); await page.waitForTimeout(800);
  const slow = await lap(), note = `1回 ${full.toFixed(2)}秒 → ${slow.toFixed(2)}秒。動きで決めた長さは ${set.toFixed(2)}秒`;
  assert.ok(Math.abs(full - set) < 0.15 && Math.abs(slow - set * 2) < 0.3, note);
  return note;
}, { alone: true });

check('上に別の画面が重なる・アプリが裏に回ると、描かない。もどると動く', async ({ page, draws }) => {
  await page.getByRole('button', { name: '別の動きにする' }).click(); await page.waitForTimeout(600);
  assert.equal(await draws(300), 0, '選ぶシートの下');
  await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  assert.ok(await draws(300) > 0);
  await page.evaluate(() => window.demo.openOverlay({ kind: 'settings' })); await page.waitForTimeout(600);
  assert.equal(await draws(300), 0, '別の画面の下');
  await page.evaluate(() => window.demo.closeOverlay()); await page.waitForTimeout(600);
  assert.ok(await draws(300) > 0);
  const hide = on => page.evaluate(v => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, on);
  await hide(true); await page.waitForTimeout(100); assert.equal(await draws(300), 0, '裏');
  await hide(false); assert.ok(await draws(300) > 0);
});

check('フォームの下に隠れた今日の画面の体は、描かない。閉じると、また描く', async ({ page, open, live, draws, button }) => {
  await page.goto(page.url().replace('tab=log', 'tab=today')); await page.waitForFunction(() => window.demo);
  const today = () => page.evaluate(() => window.probe.contexts.length); // 今日の体の 3D ができるまで待つ
  await page.waitForFunction(() => window.probe.draws > 0, null, { timeout: 20000 }); await page.waitForTimeout(800);
  assert.equal(await today(), 1); assert.ok(await draws(300) > 0, '今日の体は動いている');
  await open(); await live(); await button('止める').click(); await page.waitForTimeout(1500); // 回り込みが終わるまで
  assert.equal(await draws(500), 0, 'フォームを止めると、何も描かれない');
  await page.evaluate(() => window.demo.closeOverlay()); await page.waitForTimeout(700);
  assert.ok(await draws(400) > 0, '閉じると、今日の体がまた動く');
});

check('20回開け閉めしても、WebGL の文脈は残らない', async ({ page, open, live, alive }) => {
  const base = await alive() - 1;
  for (let i = 0; i < 20; i++) {
    await page.getByRole('button', { name: 'もどる' }).last().click();
    if (i % 4 === 3) await page.waitForTimeout(150); else await page.waitForSelector('.form-stage', { state: 'detached' }); // 閉じる途中で、また開くこともある
    await open();
    if (i % 3) await live(); // 読んでいる途中で閉じることもある
  }
  await page.waitForTimeout(1200); await live();
  assert.equal(await alive(), base + 1); assert.equal(await page.evaluate(() => document.querySelectorAll('.form-canvas canvas').length), 1);
  await page.getByRole('button', { name: 'もどる' }).last().click(); await page.waitForSelector('.form-stage', { state: 'detached' });
  assert.equal(await alive(), base);
  return `作った数 ${await page.evaluate(() => window.probe.contexts.length)}、残り ${await alive()}`;
});

check('途中で失われたら、自分で1回もどる。すぐまた失われたら知らせ、「もう一度」でもどる', async ({ page, live, alive }) => {
  const lose = () => page.evaluate(() => window.probe.contexts.at(-1).getExtension('WEBGL_lose_context').loseContext());
  await lose(); await page.waitForSelector('.form-stage.wait'); await live();
  await lose(); await page.getByText('体の動きを出せません').waitFor();
  assert.equal(await page.locator('.form-canvas canvas').count(), 0);
  await page.getByRole('button', { name: 'もう一度' }).click(); await live();
  assert.equal(await alive(), 1);
});

check('動きを減らす設定: 自動では動かず、始めと終わりを切り替えられる。「動かす」で動く', async ({ page, draws, at, button, moving }) => {
  await page.waitForTimeout(300);
  assert.equal(await at(), 0); assert.equal(await draws(400), 0);
  const rail = await page.locator('.form-rail').boundingBox();
  await page.touchscreen.tap(rail.x + rail.width - 10, rail.y + 40); await page.waitForTimeout(200); assert.equal(await at(), 1); assert.equal(await draws(300), 0);
  await page.touchscreen.tap(rail.x + 10, rail.y + 40); await page.waitForTimeout(200); assert.equal(await at(), 0);
  await button('動かす').click(); await moving();
}, { reduced: true });

check('1コマの時間。全部の種目（390×844、画素2倍。GPU が描き終わるまで）', async ({ page, live }) => {
  const ids = await page.evaluate(() => import('/src/forms/index.ts').then(m => m.FORM_LIST.map(f => f.id))), rows = [];
  for (const id of ids) {
    await page.evaluate(() => window.demo.closeOverlay()); await page.waitForSelector('.form-stage', { state: 'detached' });
    await page.evaluate(to => import('/src/forms/index.ts').then(m => { m.chooseForm('はかる種目', to); window.demo.openOverlay({ kind: 'form', ex: 'はかる種目' }); }), id);
    await live(); await page.waitForTimeout(500);
    await page.evaluate(() => { window.probe.times = []; window.probe.timing = true; }); await page.waitForTimeout(900);
    const t = (await page.evaluate(() => { window.probe.timing = false; return window.probe.times; })).sort((a, b) => a - b), at = q => t[Math.min(t.length - 1, Math.floor(t.length * q))];
    assert.ok(t.length > 30, `${id}: ${t.length}コマ`);
    rows.push({ id, half: at(0.5), slow: at(0.95), text: `${id} ${at(0.5).toFixed(1)}ms（遅い方から5% ${at(0.95).toFixed(1)}・いちばん遅い ${at(1).toFixed(1)}）` });
  }
  return `重い順に ${rows.sort((a, b) => b.half - a.half).slice(0, 6).map(r => r.text).join('、')}`;
}, { alone: true });

// 時間を測らないものは4つずつ同時に、測るものは1つずつ
const rest = checks.filter(c => !c.alone);
await Promise.all(Array.from({ length: 4 }, async () => { for (let c; (c = rest.shift());) await c.start(); }));
for (const c of checks) if (c.alone) await c.start();
await tools.close();
if (failed) process.exitCode = 1;
