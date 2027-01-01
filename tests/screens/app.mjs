// 画面のテストの土台。画面のテストは、@playwright/test ではなく、ここから test と expect を読む
//
//   import { test, expect, open, expectTidy } from './app.mjs';
//   test('…', async ({ page, server }) => {
//     await open(page, { tab: 'log' });            // ログイン済み・架空の記録・2026年11月12日 19:30
//     …
//     expect(server.tables.gym_workouts).toHaveLength(46);   // サーバーに入ったか
//   });
import { test as base, expect } from '@playwright/test';
import { FAKE_USER, FakeSupabase, fakeSession } from '../../src/dev/fake-supabase.ts';
import { FIXTURE_NOW, makeFixture } from '../../src/dev/fixture.ts';

export { expect, FAKE_USER, FIXTURE_NOW };
export const NOW = Date.parse(FIXTURE_NOW);
const TAB_LABELS = { today: '今日', log: '記録', calendar: 'カレンダー', analysis: '分析' };

export const test = base.extend({
  /** 偽のサーバー。server.offline = true で通信できなくなる。server.tables・server.ops で、届いたものを確かめる */
  server: async ({}, use) => { await use(new FakeSupabase(makeFixture(new Date(NOW)), () => NOW)); },
  /** ログインの状態。'none'（していない）・'expired'（期限切れ）に変えるときは test.use({ login: 'none' }) */
  login: ['ok', { option: true }],
  /** true にすると、時計が進む（始まりは同じ）。page.clock.fastForward(ミリ秒) で先に進められる。ふだんは 19:30 のまま止まっている */
  flowing: [false, { option: true }],
  /** 出てよいコンソールの誤り（正規表現） */
  allowErrors: [null, { option: true }],
  /** どのテストでも: 外への通信を受け、知らない通信・画面の誤りがあれば失敗にする */
  watch: [async ({ context, server, login, flowing, allowErrors }, use) => {
    const problems = [];
    await context.route(url => url.hostname !== '127.0.0.1', async route => {
      const request = route.request();
      if (server.offline) return route.abort('internetdisconnected');
      const res = server.handle({ method: request.method(), url: request.url(), body: request.postData() });
      if (!res) { problems.push(`知らない通信: ${request.method()} ${request.url()}`); return route.abort(); }
      return route.fulfill({ status: res.status, headers: res.headers, body: res.status === 204 ? '' : JSON.stringify(res.json) });
    });
    context.on('weberror', e => problems.push(`画面の誤り: ${e.error().message}`));
    context.on('console', m => {
      if (m.type() !== 'error' || /net::ERR_(INTERNET_DISCONNECTED|FAILED)/.test(m.text()) || allowErrors?.test(m.text())) return;
      if (/status of 404/.test(m.text()) && m.location().url.includes('/rest/v1/gym_reviews')) return; // 週の講評の表は、本番にまだない（ブラウザ自身の表示）
      problems.push(`コンソールの誤り: ${m.text()}`);
    });
    if (flowing) await context.clock.install({ time: NOW }); else await context.clock.setFixedTime(NOW);
    if (login !== 'none') {
      const session = JSON.stringify(fakeSession(Math.floor(NOW / 1000) + (login === 'expired' ? -7200 : 3600)));
      await context.addInitScript(s => {
        if (location.protocol !== 'http:') return; // 開く前の空のページ
        if (!localStorage.getItem('money-app-auth')) localStorage.setItem('money-app-auth', s);
      }, session);
    }
    await use(problems);
    expect(problems).toEqual([]);
  }, { auto: true }],
});

/** アプリを開き、記録が出るまで待つ。tab を渡すと、そのタブを開く */
export async function open(page, { tab, path = './' } = {}) {
  await page.goto(path);
  await expect(page.locator('.tabbar')).toBeVisible();
  await expect(page.locator('.screen')).toBeVisible();
  if (tab) await goTab(page, tab);
}

/** 下のタブを押す */
export async function goTab(page, tab) {
  const button = page.locator('.tabbar').getByRole('button', { name: TAB_LABELS[tab], exact: true });
  await button.click();
  await expect(button).toHaveAttribute('aria-current', 'page');
}

/** 端末に保存してある値（gym:<ユーザー>:v1:<name>） */
export const stored = (page, name) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), `gym:${FAKE_USER.id}:v1:${name}`);

/**
 * 画面の決まりを確かめる: 横にはみ出さない・字は 13px 以上・押せる所は 44px 以上・欄の字は 16px 以上。
 * いま見えているもの（重ねて開いた画面があれば、いちばん上）だけを見る
 */
export async function expectTidy(page) {
  await page.waitForTimeout(450); // 入る動きが終わるまで
  const problems = await page.evaluate(() => {
    const out = [];
    const layers = [...document.querySelectorAll('[role="alertdialog"], [role="dialog"]')];
    const root = layers.at(-1) ?? document.querySelector('.app');
    const name = el => `${el.tagName.toLowerCase()}「${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24)}」`;
    const visible = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest('.sr-only, [aria-hidden="true"]');
    if (document.documentElement.scrollWidth > innerWidth) out.push(`横にはみ出しています（${document.documentElement.scrollWidth}px）`);
    for (const el of root.querySelectorAll('*')) {
      if (!visible(el)) continue;
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const ownText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
      if (ownText && parseFloat(style.fontSize) < 13) out.push(`字が小さい（${style.fontSize}）: ${name(el)}`);
      if (el.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea, select') && parseFloat(style.fontSize) < 16) out.push(`欄の字が小さい（${style.fontSize}）: ${name(el)}`);
      if (el.matches('button, a[href], [role="switch"], select, input:not([type="file"])') && box.width) {
        // 見た目より大きく押せるもの（::after で広げたもの）もあるので、少し外側を押して、同じものに当たるかで見る
        const reach = (dx, dy) => { const hit = document.elementFromPoint(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy); return !hit || hit === el || el.contains(hit) || hit.contains(el); };
        const wide = box.width >= 43.5 || (reach(-21, 0) && reach(21, 0));
        const tall = box.height >= 43.5 || (reach(0, -21) && reach(0, 21));
        const onScreen = box.top >= 0 && box.bottom <= innerHeight;
        if (onScreen && !(wide && tall)) out.push(`押せる所が小さい（${Math.round(box.width)}×${Math.round(box.height)}）: ${name(el)}`);
      }
      const scroller = el.closest('.screen, .page-body, .sheet-body');
      if (scroller && box.width && box.right > scroller.getBoundingClientRect().right + 1 && !el.closest('[data-scroll-x], svg, .water')) out.push(`右にはみ出しています: ${name(el)}`);
    }
    return [...new Set(out)];
  });
  expect(problems).toEqual([]);
}

/** 指で動かす。points は [x, y] の列。ms は全体の時間 */
export async function drag(page, points, { ms = 200, hold = 0 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1], id: 1 }] : [] });
  const [first, ...rest] = points;
  await touch('touchStart', first);
  let from = first;
  const steps = 8;
  for (const to of rest) {
    for (let i = 1; i <= steps; i++) {
      await touch('touchMove', [from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps]);
      await page.waitForTimeout(ms / steps / rest.length);
    }
    from = to;
  }
  if (hold) await page.waitForTimeout(hold);
  await touch('touchEnd');
  await cdp.detach();
}

/** 指で押し続ける */
export async function press(page, locator, ms) {
  const box = await locator.boundingBox();
  await drag(page, [[box.x + box.width / 2, box.y + box.height / 2]], { hold: ms });
}

/**
 * 同じ所 [x, y] を、速く2回押す。画面の時計を止めて押すので、遅い機械でも、2回目は1回目のすぐあとになる。
 * slid は、その間に、閉じる動きだけを進めておく時間（ミリ秒）。0 なら、2回目は、出ていく途中の画面に当たる
 */
export async function pressTwice(page, at, slid = 0) {
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now())));
  await page.mouse.click(...at);
  await page.clock.runFor(50);
  await page.waitForTimeout(slid);
  await page.mouse.click(...at);
  await page.clock.resume();
}
