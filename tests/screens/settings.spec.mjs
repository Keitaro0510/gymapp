// 設定: 目的・週の目標・レスト・音と画面・バックアップ・同期の状態・前の版・データの出典
import { readFileSync } from 'node:fs';
import { test, expect, expectTidy, open, stored } from './app.mjs';

const saved = (page, key) => page.evaluate(k => localStorage.getItem(k), key);
/** いま重ねて開いている画面の題（閉じる動きが終わるまで待って比べる） */
const expectPages = (page, titles) => expect.poll(() => page.locator('.page h1').allTextContents()).toEqual(titles);
const openSettings = async page => {
  await page.getByRole('button', { name: '設定' }).click();
  await expect(page.locator('.page h1')).toHaveText('設定');
};
const body = page => page.locator('.page-body').last();
/** ダウンロードしたファイルの、名前と中身 */
async function downloaded(page, button) {
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  return { name: file.suggestedFilename(), text: readFileSync(await file.path(), 'utf8') };
}
const jsonFile = (text, name = 'gym-backup.json') => ({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
const fileInput = page => page.getByLabel('バックアップのファイル');
/** 前の版（old/）で、バックアップを書き出す */
async function exportFromOld(page) {
  await page.goto('./old/');
  await expect(page.locator('#ex-sel option')).not.toHaveCount(0);
  await page.locator('[data-tab="ex"]').click();
  return downloaded(page, page.locator('[data-action="export-data"]'));
}
/** 行の id と、種目の id をのぞいた、サーバーの中身（取り込みの結果を比べる） */
function contents(server) {
  const { gym_exercises, gym_workouts, gym_sets } = server.tables;
  const nameOf = new Map(gym_exercises.map(e => [e.id, e.name]));
  return {
    exercises: gym_exercises.map(e => [e.name, e.position, Boolean(e.deleted_at), e.primary_muscle, e.secondary_muscles]),
    workouts: gym_workouts.map(w => ({
      at: w.performed_at, date: w.date, position: w.position, sec: w.duration_sec,
      sets: gym_sets.filter(s => s.workout_id === w.id).sort((a, b) => a.position - b.position).map(s => [nameOf.get(s.exercise_id), s.kg, s.reps, s.rpe, s.note]),
    })),
  };
}

test('上から下まで、決まりどおりに出る（はみ出し・小さい字・小さいボタンがない）', async ({ page }) => {
  await open(page);
  await openSettings(page);
  const height = await body(page).evaluate(el => el.scrollHeight);
  for (let y = 0; y < height; y += 600) {
    await body(page).evaluate((el, top) => { el.scrollTop = top; }, y);
    await expectTidy(page);
  }
});

test('目的・週の目標・レスト・音・画面を消さない: 選ぶと端末に覚え、読み込み直しても残る', async ({ page, server }) => {
  await open(page);
  await openSettings(page);
  await expect(page.getByRole('radio', { name: /筋肉を大きく/ })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'いつもの回数に合わせる' })).toBeChecked();
  expect(await saved(page, 'gym:goal')).toBe(null);

  await page.getByRole('radio', { name: /重さを上げる/ }).click();
  await expect(page.getByText('大きい種目は3〜6回、小さい種目は6〜10回、腕や腹は8〜12回をねらいます')).toBeVisible();
  await expect(page.getByRole('switch', { name: 'いつもの回数に合わせる' })).toHaveCount(0);
  await page.getByRole('radio', { name: '週に4日' }).click();
  await page.getByRole('group', { name: 'レストの長さ' }).getByRole('button', { name: '3分' }).click();
  await page.getByRole('switch', { name: 'レストの終わりに音を鳴らす' }).click();
  await page.getByRole('switch', { name: '画面を消さない' }).click();
  // 前の版と同じキー・同じ形（週の目標とレストは、前の版でも同じ値になる）
  expect(await Promise.all(['gym:goal', 'gym:weekly-goal', 'gw_rest_sec', 'gym:sound', 'gym:wake-lock'].map(k => saved(page, k)))).toEqual(['strength', '4', '180', '0', '0']);

  await page.reload();
  await openSettings(page);
  await expect(page.getByRole('radio', { name: /重さを上げる/ })).toBeChecked();
  await expect(page.getByRole('radio', { name: '週に4日' })).toBeChecked();
  await expect(page.getByRole('group', { name: 'レストの長さ' }).getByRole('button', { name: '3分' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('switch', { name: '画面を消さない' })).not.toBeChecked();

  // 種目の側では「全体と同じ」と出る
  await page.getByRole('button', { name: /種目ごとに決める/ }).click();
  await expect(page.getByRole('button', { name: 'ベンチプレスのレスト 3分（全体と同じ）' })).toBeVisible();
  await page.goBack();
  await expectPages(page, ['設定']);

  // 自動・いつもの回数に、もどせる
  await page.getByRole('group', { name: 'レストの長さ' }).getByRole('button', { name: '自動' }).click();
  expect(await saved(page, 'gw_rest_sec')).toBe(null);
  await page.waitForTimeout(450); // 画面が送られて、次に押す所が、いまと同じ位置に来ることがある。0.4秒以内だと、2回押しとして受けない
  await page.getByRole('radio', { name: /筋肉を大きく/ }).click();
  await expect(page.getByRole('switch', { name: 'いつもの回数に合わせる' })).not.toBeChecked();
  await page.getByRole('switch', { name: 'いつもの回数に合わせる' }).click();
  expect(await saved(page, 'gym:goal')).toBe(null);
  expect(server.ops).toEqual([]); // 設定は、サーバーには送らない
});

test('種目ごとのレストと刻みを、一覧から決める。自動にもどすと消える', async ({ page }) => {
  await open(page);
  await openSettings(page);
  await page.getByRole('button', { name: /種目ごとに決める/ }).click();
  await expect(page.locator('.page h1').last()).toHaveText('種目ごとの刻みとレスト');
  await expectTidy(page);
  await page.getByRole('button', { name: 'ベンチプレスのレスト 2分30秒（自動）' }).click();
  await expectTidy(page);
  await page.getByRole('button', { name: 'レストを 15秒 増やす' }).click();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'ベンチプレスのレスト 2分45秒', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^シーテッドロウの刻み/ }).click();
  await page.locator('.sheet').getByRole('button', { name: 'ほか' }).click();
  for (const key of ['7', '小数点', '5']) await page.locator('.pad').getByRole('button', { name: key, exact: true }).click();
  await page.getByRole('button', { name: '決定' }).click();
  await expect(page.locator('.pad')).toHaveCount(0);
  await page.goBack();
  await expect(page.getByRole('button', { name: 'シーテッドロウの刻み 7.5kg', exact: true })).toBeVisible();
  expect(JSON.parse(await saved(page, 'gym:rest-by-ex'))).toEqual({ ベンチプレス: 165 });
  expect(JSON.parse(await saved(page, 'gym:step-by-ex'))).toEqual({ シーテッドロウ: 7.5 });

  await page.getByRole('button', { name: 'ベンチプレスのレスト 2分45秒', exact: true }).click();
  await page.locator('.sheet').getByRole('button', { name: /自動/ }).click();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'ベンチプレスのレスト 2分30秒（自動）' })).toBeVisible();
  expect(await saved(page, 'gym:rest-by-ex')).toBe(null);
  await page.goBack();
  await expectPages(page, ['設定']);
  await expect(page.getByRole('button', { name: /種目ごとに決める/ })).toContainText('1種目');
});

// ---------- バックアップ ----------

test('書き出すファイルは、前の版と1文字も変わらない（名前も）', async ({ page }) => {
  const before = await exportFromOld(page);
  await open(page);
  await openSettings(page);
  const after = await downloaded(page, page.getByRole('button', { name: '書き出す' }));
  expect(after).toEqual(before);
  const data = JSON.parse(after.text);
  expect(Object.keys(data)).toEqual(['app', 'version', 'exportedAt', 'workouts', 'exercises']);
  expect([after.name, data.app, data.version, data.workouts.length, data.exercises.length]).toEqual(['gym-backup-2026-11-12.json', 'gym-tracker-backup', 1, 45, 17]);
});

test('書き出したファイルを読み込んでも、二重にならない。前の版のファイルでも同じ', async ({ page, server }) => {
  const old = await exportFromOld(page);
  await open(page);
  await openSettings(page);
  const { text } = await downloaded(page, page.getByRole('button', { name: '書き出す' }));
  const before = structuredClone(server.tables);
  for (const file of [text, old.text, text]) {
    await fileInput(page).setInputFiles(jsonFile(file));
    await expect(page.getByText('このファイルの記録は、もうすべて入っています')).toBeVisible();
  }
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  expect(server.ops).toEqual([]);
  expect(server.tables).toEqual(before);
});

test('空の状態に読み込むと、すべて戻る。前の版で読み込んだときと、サーバーの中身が同じになる', async ({ page, server }) => {
  const { text } = await exportFromOld(page);
  const all = server.tables;
  const empty = () => { server.tables = { gym_exercises: [], gym_workouts: [], gym_sets: [] }; server.ops = []; };

  empty();
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('gym:')) localStorage.removeItem(k); });
  await page.reload();
  await page.locator('[data-tab="ex"]').click();
  await page.locator('#import-file').setInputFiles(jsonFile(text));
  await expect(page.locator('#backup-status')).toHaveText('45件の記録を追加しました');
  await expect.poll(() => server.tables.gym_workouts.length).toBe(45);
  await expect.poll(async () => (await stored(page, 'outbox')) ?? []).toEqual([]);
  const byOld = contents(server);

  empty();
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('gym:')) localStorage.removeItem(k); });
  await open(page);
  await openSettings(page);
  await fileInput(page).setInputFiles(jsonFile(text));
  await expect(page.getByRole('alertdialog')).toContainText('45回の記録と、17種目を足しますか');
  await expectTidy(page);
  await page.getByRole('button', { name: '足す', exact: true }).click();
  await expect(page.getByText('45回の記録と、17種目を足しました')).toBeVisible();
  await expect.poll(() => server.tables.gym_workouts.length).toBe(45);
  await expect.poll(async () => (await stored(page, 'outbox')) ?? []).toEqual([]);
  expect(contents(server)).toEqual(byOld);
  expect(server.tables.gym_sets).toHaveLength(all.gym_sets.length);

  // もう一度読み込んでも、増えない
  const count = server.ops.length;
  await fileInput(page).setInputFiles(jsonFile(text));
  await expect(page.getByText('このファイルの記録は、もうすべて入っています')).toBeVisible();
  expect(server.ops).toHaveLength(count);
  // 書き出すと、もとと同じ中身
  const again = await downloaded(page, page.getByRole('button', { name: '書き出す' }));
  expect(JSON.parse(again.text)).toEqual(JSON.parse(text));
});

test('足りない記録だけを足す。やめたとき・読めないファイルでは、何も変わらない', async ({ page, server }) => {
  await open(page);
  await openSettings(page);
  const one = JSON.stringify({ app: 'gym-tracker-backup', version: 1, workouts: [{ date: '2026-07-01T10:00:00.000Z', sets: [{ ex: '懸垂', kg: 0, reps: 5, rpe: '8', note: '' }] }], exercises: ['懸垂'] });
  await fileInput(page).setInputFiles(jsonFile(one));
  await expect(page.getByRole('alertdialog')).toContainText('1回の記録を足しますか');
  await page.getByRole('button', { name: 'やめる' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  for (const [text, reason] of [
    ['これは JSON ではない', 'ファイルを読み込めませんでした'], ['{"app":"ほかのアプリ"}', 'バックアップ形式が正しくありません'], ['{"workouts":[{"date":"x"}]}', 'バックアップ形式が正しくありません'],
    ['{"workouts":[{"date":"2026-07-01T10:00:00Z","sets":[{"ex":"懸垂","kg":-1,"reps":5}]}]}', '重量が範囲外です（懸垂: -1kg）'],
  ]) {
    await fileInput(page).setInputFiles(jsonFile(text));
    await expect(page.getByText(reason)).toBeVisible();
  }
  expect(server.ops).toEqual([]);

  await fileInput(page).setInputFiles(jsonFile(one)); // 同じファイルを、もう一度選べる
  await page.getByRole('button', { name: '足す', exact: true }).click();
  await expect(page.getByText('1回の記録を足しました')).toBeVisible();
  await expect.poll(() => server.tables.gym_workouts.length).toBe(46);
  expect(server.tables.gym_exercises).toHaveLength(18);
});

// ---------- 同期 ----------

test('圏外で変えた分は「送れていない」と出て、つながったら「いま送る」で送れる', async ({ page, server }) => {
  await open(page);
  await openSettings(page);
  await expect(page.getByText('すべてサーバーに保存されています')).toBeVisible();
  await expect(page.getByText('user@example.com')).toBeVisible();
  await expect(page.getByText('最後に読み込んだのは 11/12（木） 19:30')).toBeVisible();
  server.offline = true;
  await fileInput(page).setInputFiles(jsonFile('{"workouts":[],"exercises":["ケーブルクランチ"]}'));
  await page.getByRole('button', { name: '足す', exact: true }).click();
  await expect(page.getByText('送れていない変更が1件あります', { exact: true })).toBeVisible();
  expect(await stored(page, 'outbox')).toHaveLength(1);
  server.offline = false;
  await page.getByRole('button', { name: 'いま送る' }).click();
  await expect(page.getByText('すべてサーバーに保存されています')).toBeVisible();
  expect(server.tables.gym_exercises.filter(e => e.name === 'ケーブルクランチ')).toHaveLength(1);
});

test('別の端末とぶつかって止まっているときは、設定の中でも選べる', async ({ page, server }) => {
  await open(page);
  await openSettings(page);
  await page.getByRole('button', { name: /種目の管理/ }).click();
  const bench = server.tables.gym_exercises.find(e => e.name === 'ベンチプレス');
  server.editElsewhere('gym_exercises', bench.id, { notes: '別の端末で書いた' });
  await page.getByRole('button', { name: 'ベンチプレス' }).click();
  await page.getByLabel('やり方のメモ').fill('この端末で書いた');
  await page.getByLabel('やり方のメモ').blur();
  await expect(page.locator('.notice')).toBeVisible();
  await page.locator('.notice').getByRole('button', { name: 'あとで選ぶ' }).click();
  await page.goBack();
  await expectPages(page, ['設定', '種目の管理']);
  await page.goBack();
  await expectPages(page, ['設定']);
  await expect(page.getByText('1件の変更を、送らずに止めています')).toBeVisible();
  await page.getByRole('button', { name: 'この端末の内容で上書き' }).click();
  await expect(page.getByText('すべてサーバーに保存されています')).toBeVisible();
  expect(server.tables.gym_exercises.find(e => e.id === bench.id).notes).toBe('この端末で書いた');
});

// ---------- このアプリ ----------

test('データの出典に、体のデータの表示がそのまま出る', async ({ page }) => {
  const source = readFileSync(new URL('../../src/avatar/CREDITS.md', import.meta.url), 'utf8');
  const line = /^> (.+)$/m.exec(source)[1];
  await open(page);
  await openSettings(page);
  await page.getByRole('button', { name: /データの出典/ }).click();
  const sheet = page.locator('.sheet');
  await expect(sheet).toContainText(line);
  for (const [, url] of source.matchAll(/\((https:[^)]+)\)/g)) await expect(sheet.locator(`a[href="${url}"]`)).toHaveAttribute('rel', 'noopener noreferrer');
  await expectTidy(page);
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('.page h1')).toHaveText('設定');
});

test('前の版を開ける。ホーム画面に追加できる端末でだけ、その行が出る', async ({ page }) => {
  await open(page);
  await openSettings(page);
  await expect(page.getByRole('button', { name: /ホーム画面に追加/ })).toHaveCount(0);
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = async () => { window.__prompted = true; };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  await page.getByRole('button', { name: /ホーム画面に追加/ }).click();
  expect(await page.evaluate(() => window.__prompted)).toBe(true);
  await page.waitForTimeout(450); // 「追加」の行が消えた所に、次の行が来る。0.4秒以内に同じ所を押したものは、2回押しとして受けない
  await page.getByRole('button', { name: /前の版を開く/ }).click();
  await expect(page).toHaveURL(/\/old\/$/);
});

test.describe('はじめて使う人', () => {
  test('記録も種目もなくても、設定が使える', async ({ page, server }) => {
    server.tables = { gym_exercises: [], gym_workouts: [], gym_sets: [] };
    await open(page);
    await openSettings(page);
    await expect(page.getByRole('button', { name: /種目の管理/ })).toContainText('まず、よくやる種目を選びます');
    await expect(page.getByText('最近の平均')).toHaveCount(0);
    await expect(page.locator('.page')).not.toContainText(/NaN|Infinity|undefined|null/);
    const { text } = await downloaded(page, page.getByRole('button', { name: '書き出す' }));
    expect(JSON.parse(text)).toMatchObject({ workouts: [], exercises: [] });
  });
});
