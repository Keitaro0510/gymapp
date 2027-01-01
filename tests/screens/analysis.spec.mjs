// 分析の画面: 伸び・量・頻度・部位・全期間
import { test, expect, drag, expectTidy, goTab, NOW, open } from './app.mjs';

/** いま出ている大きな数字（動きが終わったあとの字） */
const figure = (page, at) => page.locator(at).evaluate(el => [...el.querySelector('number-flow-react').shadowRoot.querySelectorAll('.digit__num:not([inert]), .symbol__value')].map(n => n.textContent).join(''));
const side = page => page.locator('#an-growth .an-side');
const chart = page => page.getByRole('slider', { name: /の推移$/ });

async function pick(page, name) {
  await page.locator('.an-title').click();
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(page.locator('.an-title')).toContainText(name);
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
/** その場面まで送る */
const show = (page, id) => page.locator(`#an-${id}`).evaluate(el => el.scrollIntoView());

/** 記録を、書いたものだけに入れ替える。sets は [種目, kg, 回数] */
function only(server, sessions, parts = {}) {
  const stamp = '2026-11-01T00:00:00.000000+00:00', uid = (k, n) => `${k}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const names = [...new Set(sessions.flatMap(s => s.sets.map(x => x[0])))];
  let n = 0;
  server.tables.gym_exercises = names.map((name, i) => ({ id: uid(1, i), name, position: i, deleted_at: null, primary_muscle: parts[name] ?? null, secondary_muscles: [], notes: '', video_url: null, created_at: stamp, updated_at: stamp }));
  server.tables.gym_workouts = sessions.map((s, i) => {
    const at = new Date(NOW - s.ago * 86400_000);
    return { id: uid(2, i), performed_at: at.toISOString(), date: new Date(at.getTime() + 9 * 3600_000).toISOString().slice(0, 10), note: '', position: i, duration_sec: null, created_at: stamp, updated_at: stamp };
  });
  server.tables.gym_sets = sessions.flatMap((s, i) => s.sets.map(([ex, kg, reps], k) => ({ id: uid(3, n++), workout_id: uid(2, i), exercise_id: uid(1, names.indexOf(ex)), kg, reps, rpe: null, note: '', position: k, created_at: stamp, updated_at: stamp })));
}
/** 画面のどこにも、計算の失敗が出ていない */
async function expectClean(page) {
  await page.waitForTimeout(300);
  const bad = await page.locator('.screen').evaluate(el => [
    ...(el.innerText.match(/NaN|Infinity|undefined|null|Invalid/g) ?? []),
    ...[...el.querySelectorAll('[d], [style]')].map(e => `${e.getAttribute('d') ?? ''}${e.getAttribute('style') ?? ''}`).filter(s => /NaN|Infinity|undefined/.test(s)),
  ]);
  expect(bad).toEqual([]);
}

test('なぞると、大きな数字がその日の値に変わり、表の値と合う。離すと、もとの最高重量にもどる', async ({ page }) => {
  await open(page, { tab: 'analysis' });
  await pick(page, 'ベンチプレス');
  await expect(side(page)).toHaveText(/に更新/);
  const rest = await figure(page, '#an-growth .an-number');

  await page.locator('#an-growth').getByRole('button', { name: '表で見る' }).click();
  const rows = await page.getByRole('dialog').locator('tbody tr').evaluateAll(list => list.map(r => [...r.children].map(c => c.textContent)));
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const byDate = new Map(rows.map(([date, set, gain]) => [date, { set, gain }]));

  const box = await chart(page).boundingBox();
  const seen = new Set();
  for (const part of [.12, .35, .5, .72, .9]) {
    // 押したままの位置で、値を読む
    const cdp = await page.context().newCDPSession(page);
    const y = box.y + 90, x = box.x + box.width * part;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x - 30, y }] });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 30 + i * 5, y }] });
    await page.waitForTimeout(450);
    const [date] = (await side(page).locator('span').textContent()).split(' ');
    const row = byDate.get(date);
    expect(row, `${date} が、表にある`).toBeTruthy();
    expect(`${await figure(page, '#an-growth .an-number')}kg ${await side(page).locator('small').textContent()}`).toBe(row.set);
    await expect(side(page).locator('b')).toHaveCount(row.gain ? 1 : 0);
    if (row.gain) await expect(side(page).locator('b')).toHaveText(`${row.gain} 更新`);
    seen.add(date);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
  expect(seen.size).toBeGreaterThan(3);
  await expect(side(page)).toHaveText(/に更新/);
  await expect.poll(() => figure(page, '#an-growth .an-number')).toBe(rest);
});

test('縦に動かすと、グラフの上でもページが送れて、数字は変わらない。押すだけなら、その値のまま残る', async ({ page }) => {
  await open(page, { tab: 'analysis' });
  await pick(page, 'ベンチプレス');
  const box = await chart(page).boundingBox(), before = await side(page).textContent();
  await drag(page, [[200, box.y + 150], [203, box.y - 60]], { ms: 250 });
  expect(await page.locator('.screen').evaluate(el => el.scrollTop)).toBeGreaterThan(80);
  await expect(side(page)).toHaveText(before);

  await page.locator('.screen').evaluate(el => { el.scrollTop = 0; });
  await page.touchscreen.tap(140, box.y + 90);
  await expect(side(page)).not.toHaveText(before);
  await page.waitForTimeout(1300);
  await expect(side(page), '離しても残る').not.toHaveText(before);
  await page.locator('#an-growth .an-hero').tap();
  await expect(side(page), 'ほかの所を押すと、もどる').toHaveText(before);
});

test('期間を替えても、線は作り直さず、位置と大きさだけが変わる。選んだ種目と期間は、次に開いたときも同じ', async ({ page }) => {
  await open(page, { tab: 'analysis' });
  await pick(page, 'ベンチプレス');
  const line = page.locator('#an-growth .ch-stroke'), view = page.locator('#an-growth .ch-view').last();
  const d = await line.getAttribute('d'), at = await view.getAttribute('style');
  await page.getByRole('radio', { name: '3か月' }).click();
  await expect(page.getByRole('radio', { name: '3か月' })).toBeChecked();
  expect(await line.getAttribute('d')).toBe(d);
  expect(await view.getAttribute('style')).not.toBe(at);

  await goTab(page, 'calendar');
  await goTab(page, 'analysis');
  await expect(page.locator('.an-title')).toHaveText('ベンチプレスの最高重量');
  await expect(page.getByRole('radio', { name: '3か月' })).toBeChecked();
});

test('キーでも値を読める。3か月では、見えていない日は選ばない', async ({ page }) => {
  await open(page, { tab: 'analysis' });
  await pick(page, 'ベンチプレス');
  const slider = chart(page);
  await slider.focus();
  await page.keyboard.press('Home');
  await expect(slider).toHaveAttribute('aria-valuenow', '1');
  await expect(slider).toHaveAttribute('aria-valuetext', /^\d+\/\d+（.）\s50kg × /);
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuenow', '2');
  await page.keyboard.press('Escape');
  await expect(side(page)).toHaveText(/に更新/);
  await page.getByRole('radio', { name: '3か月' }).click();
  await slider.focus();
  await page.keyboard.press('Home');
  expect(Number(await slider.getAttribute('aria-valuenow'))).toBeGreaterThan(1);
});

test('伸びていない種目は、理由と、ためすことを1つ出す。推定1RM は、どこにも出さない', async ({ page }) => {
  await open(page, { tab: 'analysis' });
  await pick(page, 'レッグプレス');
  const band = page.locator('.an-band');
  await expect(band.locator('h2')).not.toBeEmpty();
  await expect(band.locator('.an-try')).toHaveCount(1);
  await expect(band.locator('.an-try')).toContainText('ためすなら');
  await expect(page.locator('#an-total')).toBeAttached();
  expect(await page.locator('.screen').innerText()).not.toMatch(/1RM|推定/);
  // ほかの種目を押すと、上の主役になる
  const other = page.locator('.an-grow').first(), name = await other.locator('b').textContent();
  await other.click();
  await expect(page.locator('.an-title')).toHaveText(new RegExp(`^${name}の`));
  await expect.poll(() => page.locator('.screen').evaluate(el => el.scrollTop)).toBe(0);
});

test('量: 週と月を替えられて、棒を押すと、その期間の値が大きく出る', async ({ page }) => {
  await open(page, { tab: 'analysis' });
  await show(page, 'volume');
  const scene = page.locator('#an-volume');
  await expect(scene.getByRole('heading')).toHaveText('今週の量');
  await expect(scene.locator('.an-tubes dt')).toHaveText(['やった日', 'ボリューム', 'セット', /最高重量を\s*更新した種目/]);
  await expect(scene.locator('.an-note p')).toHaveText('11/9〜11/12 と 11/2〜11/5');
  await scene.getByRole('radio', { name: '月' }).click();
  await expect(scene.getByRole('heading')).toHaveText('今月の量');
  await expect(scene.locator('.an-note p')).toHaveText('11/1〜11/12 と 10/1〜10/12');
  await scene.getByRole('button', { name: '表で見る' }).click();
  const october = await page.getByRole('dialog').locator('tbody tr').nth(1).locator('td').first().textContent();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await show(page, 'volume'); // 「表で見る」を押すときに、画面が下へ送られていることがある
  const box = await scene.locator('.ch-bars').boundingBox();
  await page.touchscreen.tap(box.x + box.width * 10.5 / 12, box.y + 80);
  await expect(scene.locator('.an-side span')).toHaveText('10月');
  const t = Number(october.replace(/[^\d]/g, '')) / 1000;
  await expect.poll(() => figure(page, '#an-volume .an-number')).toBe(t.toFixed(1));
});

test('頻度: 目標は ± で変えられて、届いた週の数が変わる。1年のどの日も、押すと値が出る', async ({ page }) => {
  await open(page, { tab: 'analysis' });
  await show(page, 'days');
  const scene = page.locator('#an-days'), text = scene.locator('.an-text');
  await expect(text).toHaveText(/^終わった11週のうち \d+週が、週3日以上$/);
  const weeks = async () => Number((await text.textContent()).match(/うち (\d+)週/)[1]);
  const at3 = await weeks();
  await scene.getByRole('button', { name: '目標を1日減らす' }).click();
  await scene.getByRole('button', { name: '目標を1日減らす' }).click();
  await expect(text).toHaveText(/週1日以上$/);
  expect(await weeks()).toBeGreaterThanOrEqual(at3);
  await expect(scene.getByRole('button', { name: '目標を1日減らす' })).toBeDisabled();
  await page.reload();
  await goTab(page, 'analysis');
  await expect(text, '開き直しても、目標は残る').toHaveText(/週1日以上$/);

  const year = scene.getByRole('slider', { name: 'この1年の、日ごとの量' });
  await year.scrollIntoViewIfNeeded();
  await year.focus();
  await page.keyboard.press('ArrowUp'); // 1つ上は、1日前（背中の日）
  await expect(scene.locator('.an-year .an-side')).toHaveText(/^11\/11（水）\d+セット$/);
  await page.keyboard.press('ArrowUp');
  await expect(scene.locator('.an-year .an-side')).toHaveText('11/10（火）記録なし');
});

test('部位: 15部位が決まった順に並び、セット数と割合を替えられる', async ({ page }) => {
  await open(page, { tab: 'analysis' });
  await show(page, 'muscles');
  const scene = page.locator('#an-muscles'), names = () => scene.locator('.an-muscle b').allTextContents();
  const before = await names();
  expect(before).toHaveLength(15);
  await expect(scene.locator('.an-lead')).toContainText('（8日前）');
  // 「目安なし」は、目安のない脊柱起立筋の行に重なる
  const free = await scene.locator('.an-zone [data-band="free"]').boundingBox(), row = await scene.locator('.an-muscles li').filter({ hasText: '脊柱起立筋' }).boundingBox();
  expect(free.y).toBeGreaterThan(row.y);
  expect(free.y + free.height).toBeLessThan(row.y + row.height);
  await scene.getByRole('radio', { name: '今月の割合' }).click();
  await expect(scene.locator('.an-groups li')).toHaveText([/^押す\d+%$/, /^引く\d+%$/, /^脚\d+%$/, /^体幹\d+%$/]);
  expect(await names()).toEqual(before);
});

test('全期間: 合計と、種目ごとの最高重量・ボリューム。ふり返りを開ける', async ({ page }) => {
  await open(page, { tab: 'analysis' });
  await show(page, 'total');
  const scene = page.locator('#an-total');
  await expect.poll(() => figure(page, '#an-total .an-sums div:nth-child(1) dd')).toBe('45');
  const order = () => scene.locator('.an-by li:not([data-off])').evaluateAll(list => list.map(li => [Number(li.style.transform.match(/([\d.]+)px/)[1]), li.textContent]).sort((a, b) => a[0] - b[0]).map(x => x[1]));
  const kg = texts => texts.map(t => Number(t.replace(/[^\d.]/g, '')));
  await scene.getByRole('button', { name: /種目を見る$/ }).click();
  for (const by of ['最高重量', 'ボリューム']) {
    await scene.getByRole('radio', { name: by }).click();
    const values = kg(await order());
    expect(values.length).toBeGreaterThan(10);
    expect(values, `${by}の大きい順`).toEqual([...values].sort((a, b) => b - a));
  }
  await scene.getByRole('button', { name: '11月のふり返り' }).click();
  await expect(page.locator('.page')).toBeVisible();
});

test('記録がまだないときは、次にすることが分かる', async ({ page, server }) => {
  only(server, []);
  await open(page, { tab: 'analysis' });
  await expectTidy(page);
  await page.getByRole('button', { name: '記録する' }).click();
  await expect(page.locator('.tabbar button[aria-current="page"]')).toHaveText('記録');
});

const LONG = 'インクラインダンベルベンチプレス（ワイドグリップ・片手ずつ）';
for (const [name, sessions, title] of [
  ['1件だけ', [{ ago: 2, sets: [['ベンチプレス', 60, 8]] }], 'ベンチプレスの最高重量'],
  ['同じ重さが続く', Array.from({ length: 12 }, (_, i) => ({ ago: i * 4, sets: [['ベンチプレス', 60, 8], ['ベンチプレス', 60, 8]] })), 'ベンチプレスの最高重量'],
  ['0kg だけ', Array.from({ length: 9 }, (_, i) => ({ ago: i * 5, sets: [['懸垂', 0, 12 - i]] })), '懸垂の最多回数'],
  ['同じ日に2回・先の日付・長い名前', [{ ago: 0, sets: [[LONG, 142.5, 8]] }, { ago: 0, sets: [[LONG, 140, 8]] }, { ago: -2, sets: [[LONG, 102.5, 8]] }, { ago: 400, sets: [[LONG, 97.5, 8]] }], `${LONG}の最高重量`],
]) {
  test(`端の場合: ${name}`, async ({ page, server }) => {
    only(server, sessions);
    await open(page, { tab: 'analysis' });
    await expect(page.locator('.an-title')).toHaveText(title);
    await expect(page.locator('#an-total')).toBeAttached();
    for (const id of ['volume', 'days', 'muscles', 'total']) { await show(page, id); await page.waitForTimeout(150); }
    await expectClean(page);
    await expect(page.locator('#an-muscles')).toContainText('種目に部位を付ける');
  });
}

for (const width of [360, 390, 430]) {
  test(`幅 ${width}px で、はみ出しも、小さい字もない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, { tab: 'analysis' });
    await pick(page, 'トライセプスプレスダウン');
    await expectTidy(page);
    for (const id of ['volume', 'days', 'muscles', 'total']) {
      await show(page, id);
      await expectTidy(page);
    }
    await expectClean(page);
    expect(await page.locator('.screen').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test('動きを減らす設定でも、線と値が出る', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, { tab: 'analysis' });
  await pick(page, 'ベンチプレス');
  expect(await page.locator('#an-growth .ch-view').last().evaluate(el => parseFloat(getComputedStyle(el).transitionDuration))).toBeLessThan(.02);
  await expect(page.locator('#an-growth .ch-stroke')).toBeVisible();
  expect(await figure(page, '#an-growth .an-number')).toBe('62.5');
});
