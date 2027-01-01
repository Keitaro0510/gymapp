// 今日の画面: 体・コーチのひとこと・記録のつづき・メニューを組む・部位のシート・週の目標・講評
import { fitFrame } from '../../src/avatar/callouts.ts';
import { STILL } from '../../src/avatar/still/data.ts';
import { test as base, expect, expectTidy, drag, FAKE_USER, goTab, NOW, open, pressTwice, stored } from './app.mjs';

const MISSING = { code: 'PGRST205', details: null, hint: null, message: "Could not find the table 'public.gym_reviews' in the schema cache" };
/** 講評の表（gym_reviews）。reviews.rows が null なら、本番と同じで、表がまだない（404）。reviews.asked は聞かれた回数 */
const test = base.extend({
  reviews: [async ({ server }, use) => {
    const reviews = { rows: null, asked: 0 }, handle = server.handle.bind(server);
    server.handle = request => {
      if (request.method !== 'GET' || !new URL(request.url).pathname.endsWith('/gym_reviews')) return handle(request);
      reviews.asked++;
      return { status: reviews.rows ? 200 : 404, json: reviews.rows ?? MISSING, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' } };
    };
    await use(reviews);
  }, { auto: true }],
});
test.use({ allowErrors: /status of 404/ }); // 表がまだないときの、ブラウザ自身の表示

const DAY = 86_400_000;
const at = (days, hours = 0) => new Date(NOW + days * DAY + hours * 3_600_000).toISOString();
/** 記録を1回分足す（sets は [種目名, kg, 回数]） */
function addWorkout(server, performed_at, sets) {
  const n = server.tables.gym_workouts.length, stamp = '2026-11-01T00:00:00+00:00';
  const workout_id = `90000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  server.tables.gym_workouts.push({ id: workout_id, performed_at, date: performed_at.slice(0, 10), note: '', position: n, duration_sec: 1800, created_at: stamp, updated_at: stamp });
  sets.forEach(([name, kg, reps], position) => server.tables.gym_sets.push({
    id: `91000000-0000-4000-8${String(n).padStart(3, '0').slice(-3)}-${String(position).padStart(12, '0')}`, workout_id, exercise_id: server.tables.gym_exercises.find(e => e.name === name).id,
    kg, reps, rpe: null, note: '', position, created_at: stamp, updated_at: stamp,
  }));
}
/** 入力中の記録を、端末に置いておく（minutes は、今から何分前に入れたか） */
async function seedDraft(page, sets) {
  const list = sets.map(([ex, kg, reps, minutes], i) => ({ id: `s${i}`, ex, kg, reps, rpe: null, note: '', at: NOW - minutes * 60_000 }));
  const draft = { v: 1, startedAt: list[0].at, sets: list, plan: [], ex: list[0].ex, rest: null };
  await page.addInitScript(([key, text]) => { if (location.protocol === 'http:' && !localStorage.getItem(key)) localStorage.setItem(key, text); }, [`gym:${FAKE_USER.id}:draft`, JSON.stringify(draft)]);
}
/** 体を押す。x・y は、静止画の枠の中の場所（静止画でも 3D でも、同じ所にある） */
async function tapBody(page, [x, y]) {
  const box = await page.locator('.today-body').boundingBox(), frame = fitFrame(box.width, box.height);
  await page.mouse.click(box.x + frame.x + x * frame.scale, box.y + frame.y + y * frame.scale);
}
const tapMuscle = (page, side, muscle) => tapBody(page, STILL[side].muscles[muscle].left);
const WAIST = [300, 540]; // 後ろを向いた体の、腰の真ん中
/** 体が後ろを向き終わるまで待つ（静止画の体は、CPU だけで描く機械では、裏返りに1秒より長くかかる） */
async function turned(page) {
  await page.waitForTimeout(900);
  await page.waitForFunction(() => document.querySelector('.today-body').getAnimations({ subtree: true }).every(a => a.playState !== 'running'));
}
const word = page => page.locator('.today-word');
const range = (page, name) => page.getByRole('radio', { name, exact: true });
const sheet = page => page.getByRole('dialog').last();
const scrollDown = page => page.locator('.screen').evaluate(el => el.scrollTo(0, el.scrollHeight));

test('開くと、使った部位が灯った体と、コーチのひとことと、メニューのボタンが出る', async ({ page, reviews }) => {
  await open(page);
  await expect(page.locator('h1')).toHaveText('今週の負荷'); // 今日はまだ記録がないので、今週
  await expect(range(page, '今週')).toBeChecked();
  await expect(range(page, '後')).toBeChecked(); // いちばん濃い広背筋が、よく見える向き
  await expect(page.locator('.today-body')).toHaveAttribute('aria-label', /広背筋 \d+%/);
  await expect(page.locator('.today-body [data-text]')).toHaveCount(3);
  await expect(word(page)).toHaveText('今日は脚がおすすめ');
  await expect(page.getByText('脚が8日あいています。')).toBeVisible();
  await expect(page.getByRole('button', { name: 'メニューを組む' })).toBeVisible();
  await expectTidy(page);

  // 下に続くもの。講評の表がまだなくても（404）、知らせは出ず、端末の計算の文が出る
  await scrollDown(page);
  await expect(page.getByText('あと1日で、目標の3日です')).toBeVisible();
  await expect(page.locator('.week .done')).toHaveCount(2);
  await expect.poll(() => reviews.asked).toBe(1);
  await expect(page.locator('.review')).toContainText('先週は2日・24セット');
  await expect(page.locator('.review')).not.toContainText('おすすめ'); // もう今週の記録があるので、古いすすめは出さない
  await expect(page.getByText('記録の数から、この端末で書きました')).toBeVisible();
  await expect(page.locator('.part-row').first()).toHaveText(/100%$/);
  await expect(page.locator('.notice')).toHaveCount(0);
  await expectTidy(page);
});

test('範囲と向きを切り替えられる。今日・今週は覚え、回復は覚えない（前の版と同じキー）', async ({ page }) => {
  await open(page);
  await range(page, '前').click();
  await range(page, '今日').click();
  await expect(page.locator('h1')).toHaveText('今日の負荷');
  await expect(page.locator('.screen-head .sub')).toHaveText('今日は、まだ記録なし');
  await expect(range(page, '前')).toBeChecked(); // 自分で選んだ向きは、そのまま
  await scrollDown(page);
  await expect(page.getByText('今日は、まだ記録がありません。記録すると、使った部位が光ります。')).toBeVisible();
  await goTab(page, 'calendar');
  await goTab(page, 'today');
  await expect(range(page, '今日')).toBeChecked();
  await range(page, '今週').click();
  expect(await page.evaluate(() => localStorage.getItem('gym:body-range'))).toBe('week');

  await range(page, '後').click();
  await range(page, '回復').click();
  await expect(page.locator('h1')).toHaveText('回復の目安');
  await expect(page.locator('.today-body [data-text]').first()).toHaveText(/あと\d+時間$/);
  expect(await page.evaluate(() => localStorage.getItem('gym:body-range'))).toBe('week');
  await scrollDown(page);
  await expect(page.getByText('目安の時間を過ぎた部位')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('回復しました');
});

test('横に払うと、体が裏返る。縦に払うと、下の続きが見える', async ({ page }) => {
  await page.route(/avatar3d|\.glb/, route => route.abort()); // 静止画のまま（3Dの回り方は tools/avatar/view-test.mjs）
  await open(page);
  await expect(range(page, '後')).toBeChecked();
  await drag(page, [[120, 330], [270, 336]]);
  await expect(range(page, '前')).toBeChecked();
  await drag(page, [[195, 400], [195, 120]]);
  await expect.poll(() => page.locator('.screen').evaluate(el => el.scrollTop)).toBeGreaterThan(100);
  await expect(range(page, '前')).toBeChecked();
});

test.describe('今日の様子で、ひとことと主ボタンが変わる', () => {
  test('今日もう記録した', async ({ page, server }) => {
    addWorkout(server, at(0, -2), [['ベンチプレス', 60, 10], ['ベンチプレス', 60, 9], ['クランチ', 0, 20]]);
    await open(page);
    await expect(page.locator('h1')).toHaveText('今日の負荷');
    await expect(word(page)).toHaveText('おつかれさまでした');
    await expect(range(page, '前')).toBeChecked();
    await expect(page.locator('.today-body')).toHaveAttribute('aria-label', /胸 100%/);
    await expect(page.locator('.today-foot .btn-go')).toHaveCount(0); // だいだいのボタンで急かさない
    await scrollDown(page);
    await expect(page.locator('.part-row', { hasText: '腹' })).toHaveText('腹1セット'); // 自重は、割合の代わりにセット数
    await expect(page.getByText('目標の3日に届いています')).toBeVisible();
  });

  test('どこも回復中', async ({ page, server }) => {
    addWorkout(server, at(-.1), []); // セットのない記録があっても、数えない
    const all = ['ベンチプレス', 'ラットプルダウン', 'バーベルスクワット', 'ダンベルショルダープレス', 'ダンベルサイドレイズ', 'フェイスプル', 'トライセプスプレスダウン', 'ダンベルカール', 'クランチ', 'レッグカール', 'カーフレイズ'];
    addWorkout(server, at(-1), all.flatMap(n => [[n, 20, 10], [n, 20, 10], [n, 20, 10]]));
    await open(page);
    await expect(word(page)).toHaveText('今日は休むか、軽めに');
    await expect(page.getByRole('button', { name: 'メニューを組む' })).toHaveClass(/btn-ghost/);
    await expectTidy(page);
  });

  test('入力中の記録がある', async ({ page }) => {
    await seedDraft(page, [['ラットプルダウン', 50, 10, 12], ['ラットプルダウン', 50, 10, 9], ['シーテッドロウ', 45, 10, 2]]);
    await open(page);
    await goTab(page, 'today');
    await expect(word(page)).toHaveText('記録の途中です');
    await page.getByRole('button', { name: /^記録のつづき\s*（3セット・12分）$/ }).click();
    await expect(page.locator('.tabbar [aria-current="page"]')).toHaveText('記録');
  });

  test('昨日の入力が、途中のまま', async ({ page }) => {
    await seedDraft(page, [['ラットプルダウン', 50, 10, 24 * 60]]);
    await open(page);
    await page.getByRole('button', { name: 'この続きを記録する' }).click(); // 起動すると、記録の画面が、先にどうするかを聞く
    await goTab(page, 'today');
    await expect(word(page)).toHaveText('昨日の記録が、途中です');
    await expect(page.getByRole('button', { name: /^記録のつづき\s*（1セット）$/ })).toBeVisible(); // 何分たったかは出さない
  });

  test('記録も種目もない', async ({ page, server }) => {
    server.tables = { gym_exercises: [], gym_workouts: [], gym_sets: [] };
    await open(page);
    await expect(word(page)).toHaveText('最初の1セットを記録しましょう');
    await range(page, '回復').click();
    await expect(page.locator('.today-body [data-text]')).toHaveCount(0);
    await range(page, '今週').click();
    await scrollDown(page);
    await expect(page.getByText('目標は週3日です')).toBeVisible();
    await expect(page.getByText('ふり返り')).toHaveCount(0);
    await expect(page.locator('.app')).not.toContainText(/NaN|Infinity|undefined|null/);
    await expectTidy(page);
    await page.locator('.part-chip', { hasText: '胸' }).click();
    await expect(sheet(page)).toContainText('まだ記録がありません');
    await expect(sheet(page)).toContainText('この部位の種目は、まだありません。');
    await expectTidy(page);
    await sheet(page).getByRole('button', { name: '胸でメニューを組む' }).click();
    await expect(sheet(page)).toContainText('まだ種目がありません');
    await sheet(page).getByRole('button', { name: '種目の一覧を開く' }).click();
    await expect(page.locator('.page h1')).toHaveText('種目の管理');
  });

  test('種目に部位が1つも付いていない', async ({ page, server }) => {
    server.tables.gym_exercises = server.tables.gym_exercises.map(e => ({ ...e, primary_muscle: null, secondary_muscles: [] }));
    await open(page);
    await expect(word(page)).toHaveText('種目に部位を付けましょう');
    await range(page, '今週').click();
    await scrollDown(page);
    await expect(page.getByText('今週の記録は、部位が決まっていない種目だけです。')).toBeVisible();
    await expect(page.getByText(/数えていない種目: .*ベンチプレス/)).toBeVisible();
    await page.getByRole('button', { name: '部位を決める' }).click();
    await expect(page.locator('.page h1')).toHaveText('種目の管理');
  });
});

test.describe('メニューを組む', () => {
  test('部位と時間を選び、1つ替えて、1つ外して、始められる', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'メニューを組む' }).click();
    await expect(sheet(page).getByText('8日あいた脚にしました')).toBeVisible();
    await expect(range(page, /^おまかせ/)).toBeChecked();
    await expectTidy(page);
    await range(page, /^胸/).click();
    await range(page, '60分').click();
    const names = () => sheet(page).locator('.menu-row p:first-child').allTextContents();
    await expect.poll(async () => (await names())[0]).toBe('ベンチプレス');
    await expect(sheet(page).locator('.menu-row').first()).toHaveText(/kg×\d+回×\dセット/);
    await expect(sheet(page).locator('.menu-row').first().locator('.menu-why')).not.toBeEmpty();
    await expectTidy(page);

    const before = await names();
    await sheet(page).getByRole('button', { name: `${before[1]}を替える・外す` }).click();
    await expect(page.locator('.menu-swap')).toBeVisible();
    await expectTidy(page);
    if (await page.locator('.menu-swap .row').count()) await page.locator('.menu-swap .row').first().click();
    else await page.locator('.menu-swap').getByText('閉じる').press('Enter');
    await expect(page.locator('.menu-swap')).toHaveCount(0);

    const last = (await names()).at(-1), minutes = await sheet(page).locator('.menu-total .num').textContent();
    await sheet(page).getByRole('button', { name: `${last}を替える・外す` }).click();
    await page.getByRole('button', { name: 'メニューから外す' }).click();
    await expect(page.locator('.menu-swap')).toHaveCount(0);
    expect(await names()).not.toContain(last);
    expect(Number(await sheet(page).locator('.menu-total .num').textContent())).toBeLessThan(Number(minutes));
    await page.getByRole('button', { name: '元にもどす' }).click();
    await expect.poll(names).toContain(last);

    const chosen = await names();
    await sheet(page).getByRole('button', { name: 'このメニューで始める' }).click();
    await expect(page.locator('.tabbar [aria-current="page"]')).toHaveText('記録');
    const draft = await page.evaluate(k => JSON.parse(localStorage.getItem(k)), `gym:${FAKE_USER.id}:draft`);
    expect(draft.plan.map(i => i.ex)).toEqual(chosen);
    expect(draft.sets).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('gym:menu-minutes'))).toBe('60');
  });

  test('全部外しても、元に戻せる。外した種目は、時間を変えても入らない', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'メニューを組む' }).click();
    const rows = sheet(page).locator('.menu-row'), first = await rows.first().locator('p').first().textContent();
    const drop = async () => {
      await rows.first().getByRole('button', { name: /替える・外す/ }).click();
      await page.getByRole('button', { name: 'メニューから外す' }).click();
      await expect(page.locator('.menu-swap')).toHaveCount(0);
    };
    await drop();
    await range(page, '90分').click();
    await expect(sheet(page).locator('.menu-row', { hasText: first })).toHaveCount(0);
    for (let n = await rows.count(); n > 0; n--) await drop();
    await expect(sheet(page)).toContainText('種目がなくなりました');
    await expect(sheet(page).getByRole('button', { name: 'このメニューで始める' })).toHaveCount(0);
    await sheet(page).getByRole('button', { name: '外した種目を戻す' }).click();
    await expect(sheet(page).locator('.menu-row', { hasText: first })).toHaveCount(1);
  });

  test('幅 320px: 「3セット」が途中で折れない。始めた記録の画面で、次の種目が下のタブに隠れない', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page);
    await page.getByRole('button', { name: 'メニューを組む' }).click();
    const row = sheet(page).locator('.menu-row').first();
    await expect(row.locator('.menu-amount')).toHaveText(/セット$/);
    await expectTidy(page);
    expect((await row.locator('.menu-amount').boundingBox()).height).toBeLessThan(30); // 1行
    await expect(row.getByRole('button', { name: /のフォームを見る$/ })).toBeVisible(); // 絵だけでも、名前は残る
    await expect(row.getByRole('button', { name: /を替える・外す$/ })).toBeVisible();
    await sheet(page).getByRole('button', { name: 'このメニューで始める' }).click();
    await expect(page.locator('.log-next')).toContainText('次の種目');
    await expectTidy(page);
    expect((await page.locator('.log-prev').boundingBox()).height).toBeLessThan(45);
    // 見るのは、字の下のふち。GitHub の機械は字の幅が広く、種目の名前が2行になって、行の下の空きの分だけ下がる
    const next = await page.locator('.log-next .truncate').boundingBox();
    expect(next.y + next.height).toBeLessThanOrEqual((await page.locator('.tabbar').boundingBox()).y + 1);
  });

  test('「戻る」で、替えるシート → メニューのシートの順に閉じる', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'メニューを組む' }).click();
    await sheet(page).getByRole('button', { name: /替える・外す/ }).first().click();
    await expect(page.locator('.menu-swap')).toBeVisible();
    await expect(page.locator('.veil')).toHaveCount(2); // 後ろのメニューも暗くなる
    await page.goBack();
    await expect(page.locator('.menu-swap')).toHaveCount(0);
    await expect(page.locator('.veil')).toHaveCount(1);
    await expect(page.locator('.menu')).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('替えるシートの外側を速く2回押しても、下のメニューは閉じない（外した種目がもどらない）', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'メニューを組む' }).click();
    const swap = () => sheet(page).getByRole('button', { name: /替える・外す/ }).first().click(), names = () => page.locator('.menu-row p:first-child').allTextContents();
    await swap();
    await page.getByRole('button', { name: 'メニューから外す' }).click();
    await expect(page.locator('.menu-swap')).toHaveCount(0);
    const mine = await names(), outside = [195, 90]; // どちらのシートよりも上で、「外しました」の知らせよりは下
    for (const slid of [0, 600]) {
      await swap();
      await expect(page.locator('.menu-swap')).toBeVisible();
      await page.waitForTimeout(700); // 出たばかりのシートは、外側を押しても閉じない
      await pressTwice(page, outside, slid);
      await expect(page.locator('.menu-swap')).toHaveCount(0);
      await page.waitForTimeout(700);
      expect(await names()).toEqual(mine);
    }
    await page.mouse.click(...outside); // 1回なら、いつもどおり閉じる
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

test.describe('部位のシート', () => {
  test('「背中でメニューを組む」を速く2回押しても、組んだメニューが開いたままで、始まらない', async ({ page }) => {
    await open(page);
    await turned(page);
    for (const slid of [0, 300, 600]) {
      await tapMuscle(page, 'back', 'lats');
      const go = sheet(page).getByRole('button', { name: '背中でメニューを組む' });
      await expect(go).toBeVisible();
      await page.waitForTimeout(700);
      const b = await go.boundingBox();
      await pressTwice(page, [b.x + b.width / 2, b.y + b.height / 2], slid);
      await page.waitForTimeout(700);
      await expect(page.locator('.menu')).toBeVisible();
      await page.goBack();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  });

  test('体を押すと開く。その部位の種目と、メニューへ行ける', async ({ page }) => {
    await open(page);
    await expect(range(page, '後')).toBeChecked();
    await turned(page);
    await tapMuscle(page, 'back', 'lats');
    await expect(sheet(page).locator('.sheet-title')).toHaveText('広背筋');
    await expect(sheet(page)).toContainText(/あと\d+時間/);
    await expect(sheet(page)).toContainText(/目安は、.+ごろ/);
    await expect(sheet(page)).toContainText('直近7日');
    await expect(sheet(page).getByRole('button', { name: /懸垂.*自重/ })).toBeVisible();
    await expectTidy(page);
    await sheet(page).getByRole('button', { name: /ラットプルダウン/ }).click();
    await expect(page.locator('.page h1')).toHaveText('ラットプルダウン');
    await page.goBack();
    await expect(page.locator('.page')).toHaveCount(0);
    await sheet(page).getByRole('button', { name: '背中でメニューを組む' }).click();
    await expect(sheet(page).locator('.sheet-title')).toHaveText('メニューを組む');
    await expect(range(page, /^背中/)).toBeChecked();
    await expect(page.getByRole('dialog')).toHaveCount(1);
  });

  test('体を速く2回押しても、開いたまま。そのあと外側を押すと、閉じる', async ({ page }) => {
    await open(page);
    await turned(page);
    await page.clock.pauseAt(NOW); // 画面の時計を止めて押す（遅い機械でも、2回目が、開いてすぐになるように）
    await tapMuscle(page, 'back', 'lats');
    await page.clock.runFor(50);
    await tapMuscle(page, 'back', 'lats'); // まだ上がる途中のシートの、外側に当たる
    await page.clock.resume();
    await page.waitForTimeout(700);
    await expect(sheet(page).locator('.sheet-title')).toHaveText('広背筋');
    await expect(sheet(page)).toBeFocused();
    await page.mouse.click(195, 20);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('脊柱起立筋: 腰を押すと開く。そこから組むと、その部位を使う種目が先頭に入る', async ({ page, server }) => {
    Object.assign(server.tables.gym_exercises.find(e => e.name === 'レッグカール'), { name: 'デッドリフト', primary_muscle: 'glutes', secondary_muscles: ['erector', 'hamstrings'] });
    await open(page);
    await turned(page);
    await tapBody(page, WAIST);
    await expect(sheet(page).locator('.sheet-title')).toHaveText('脊柱起立筋');
    await expectTidy(page);
    await sheet(page).getByRole('button', { name: '脚でメニューを組む' }).click();
    const top = sheet(page).locator('.menu-row p:first-child').first();
    await expect(top).toHaveText('デッドリフト');
    await range(page, '30分').click();
    await expect(top).toHaveText('デッドリフト');
    await range(page, /^胸/).click();
    await expect(sheet(page).locator('.menu-row', { hasText: 'デッドリフト' })).toHaveCount(0);
  });

  test('脊柱起立筋を使う種目が1つもないときは、メニューの代わりに、種目の一覧へ', async ({ page }) => {
    await open(page);
    await turned(page);
    await tapBody(page, WAIST);
    await expect(sheet(page)).toContainText('この部位の種目は、まだありません。');
    await expect(sheet(page).getByRole('button', { name: /メニューを組む/ })).toHaveCount(0);
    await sheet(page).getByRole('button', { name: '種目の一覧を開く' }).click();
    await expect(page.locator('.page h1')).toHaveText('種目の管理');
  });

  test('目安の時間を過ぎた部位', async ({ page }) => {
    await open(page);
    await scrollDown(page);
    await page.locator('.part-chip', { hasText: '大腿四頭筋' }).click();
    await expect(sheet(page)).toContainText('目安の時間を過ぎました');
    await expect(sheet(page)).toContainText('最後に使ったのは、11月4日');
    await expect(sheet(page).getByRole('button', { name: '脚でメニューを組む' })).toHaveClass(/btn-go/);
  });
});

test.describe('週の講評', () => {
  test('Claude の文が届いていれば、それを出す。次に圏外で開いても出る', async ({ page, server, reviews }) => {
    reviews.rows = [{ week_start: '2026-11-02', body: '先週は<b>脚</b>をしっかりできました。\n\n今週は胸から。' }];
    await open(page);
    await scrollDown(page);
    await expect(page.getByText('Claude が書きました')).toBeVisible();
    await expect(page.locator('.review')).toContainText('先週は<b>脚</b>をしっかりできました。'); // 文字のまま出す
    server.offline = true;
    await page.reload();
    await scrollDown(page);
    await expect(page.locator('.review')).toContainText('しっかりできました。');
    await expect(page.getByText('Claude が書きました')).toBeVisible();
  });

  test('古い講評だけなら、端末の計算の文を出す', async ({ page, reviews }) => {
    reviews.rows = [{ week_start: '2026-10-19', body: '3週間前の文' }];
    await open(page);
    await scrollDown(page);
    await expect.poll(() => reviews.asked).toBe(1);
    await expect(page.locator('.review')).toContainText('先週は');
    await expect(page.locator('.app')).not.toContainText('3週間前の文');
  });

  test('タブを行き来しても、何度も聞きに行かない', async ({ page, reviews }) => {
    await open(page);
    await expect.poll(() => reviews.asked).toBe(1);
    await goTab(page, 'calendar');
    await goTab(page, 'today');
    await page.waitForTimeout(1900);
    expect(reviews.asked).toBe(1);
  });
});

test('圏外で 3D が読めなくても、静止画の体で同じように使える', async ({ page, server }) => {
  await page.route(/avatar3d|\.glb/, route => route.abort('internetdisconnected'));
  await open(page);
  await expect(word(page)).toHaveText('今日は脚がおすすめ');
  server.offline = true;
  await page.reload();
  await expect(word(page)).toHaveText('今日は脚がおすすめ');
  await expect(page.locator('.today-body img').locator('visible=true').first()).toBeVisible();
  await expect(page.locator('.today-body canvas')).toHaveCount(0);
  await tapMuscle(page, 'back', 'upper_back');
  await expect(sheet(page).locator('.sheet-title')).toHaveText('僧帽筋・菱形筋');
  await page.goBack();
  await range(page, '前').click();
  await expect(page.locator('.today-body [data-text]').first()).toBeVisible();
});

test('はじめて読み込むとき（端末に写しがない）は、「記録がない」とは言わない', async ({ page, server }) => {
  server.offline = true;
  await page.goto('./');
  await expect(word(page)).toHaveText('読み込んでいます');
  await expect(word(page)).toHaveText('まだ記録を読めていません', { timeout: 20_000 }); // 何度か試してから、あきらめる
  await expect(page.locator('.app')).not.toContainText('記録はまだありません');
  await expect(page.getByRole('button', { name: '記録をはじめる' })).toBeVisible();
});

test('年末年始は、年のふり返りを開ける', async ({ page, context }) => {
  await context.clock.setFixedTime(new Date('2026-12-29T12:00:00+09:00'));
  await open(page);
  await expect(range(page, '回復')).toBeChecked(); // 今週の記録がなければ、回復の体
  await scrollDown(page);
  await page.getByRole('button', { name: /2026 ?年のふり返り/ }).click(); // 数字と字は別の要素なので、読み上げの名前には間に空白が入る
  await expect(page.locator('.page')).toBeVisible();
});

/** 体の横の数字と、題・切り替え・ひとことの重なり */
const clashes = page => page.evaluate(() => {
  const box = el => el.getBoundingClientRect(), hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const text = [...document.querySelectorAll('.today-body [data-text]')].filter(el => el.checkVisibility({ visibilityProperty: true })), others = [...document.querySelectorAll('.screen-head h1, .screen-head .sub, .today-foot .seg, .today-foot > p')].filter(el => el.checkVisibility());
  return text.flatMap(t => others.filter(o => hit(box(t), box(o))).map(o => `${t.textContent} と ${o.textContent}`));
});

for (const [width, height] of [[360, 640], [390, 844], [430, 932]]) {
  test(`${width}×${height}: 数字と文字が重ならない。長い種目名でも崩れない`, async ({ page, server }) => {
    server.tables.gym_exercises = server.tables.gym_exercises.map(e => (e.name === 'レッグプレス' ? { ...e, name: 'スミスマシンブルガリアンスクワット' } : e));
    await page.setViewportSize({ width, height });
    await open(page);
    for (const name of ['今週', '回復']) {
      await range(page, name).click();
      await page.locator('.screen').evaluate(el => { el.scrollTop = 0; }); // 入ってくる動きの間に押すと、Playwright が画面を流すことがある
      await page.waitForTimeout(900);
      expect(await clashes(page)).toEqual([]);
      await expectTidy(page);
    }
    await page.getByRole('button', { name: 'メニューを組む' }).click();
    await expect(sheet(page).locator('.menu-row').first()).toBeVisible();
    await expectTidy(page);
  });
}

for (const [width, height] of [[360, 640], [390, 844]]) {
  test(`${width}×${height}: 脚だけの日も、低い所の数字が、切り替えに重ならない`, async ({ page, server }) => {
    server.tables.gym_exercises = server.tables.gym_exercises.map(e => (e.name === 'クランチ' ? { ...e, name: 'カーフレイズ', primary_muscle: 'calves', secondary_muscles: [] } : e));
    addWorkout(server, at(0, -2), [['バーベルスクワット', 72.5, 8], ['カーフレイズ', 60, 15], ['カーフレイズ', 60, 15]]);
    await page.setViewportSize({ width, height });
    await open(page);
    for (const name of ['今日', '回復']) {
      await range(page, name).click();
      await page.locator('.screen').evaluate(el => { el.scrollTop = 0; });
      await expect(page.locator('.today-body [data-text]').filter({ hasText: 'ふくらはぎ' })).toBeVisible();
      await page.waitForTimeout(900);
      expect(await clashes(page)).toEqual([]);
      await expectTidy(page);
    }
  });
}

test('動きを減らす設定では、最初から灯っている', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await expect(page.locator('.today-body [data-text]')).toHaveCount(3);
  expect(await stored(page, 'server')).not.toBeNull();
});
