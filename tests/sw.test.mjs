// Service Worker（sw.js）と公開の決まり（scripts/finalize-sw.mjs）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { finalizeServiceWorker } from '../scripts/finalize-sw.mjs';
import { FakeCacheStorage, runServiceWorker } from './fake-sw.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sw = read('sw.js');
const assets = [...sw.match(/const ASSETS = \[([\s\S]*?)\];/)[1].matchAll(/'\.\/([^']*)'/g)].map(m => m[1]).filter(Boolean);

// ---------- リポジトリの中の sw.js ----------

test('CACHE_NAME は、リポジトリでは gymapp-dev のまま（公開するときに中身の指紋に置き換える）', () => {
  assert.match(sw, /const CACHE_NAME = 'gymapp-dev';/);
  assert.equal(sw.split("'gymapp-dev'").length - 1, 1, "'gymapp-dev' は1か所だけ（2か所あると両方置き換わる）");
});

test('開発用 ASSETS のファイルは存在する', () => {
  for (const f of assets) assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), `${f} がありません`);
});

test('manifest は今までどおり ./index.html から始まり、アイコンがある', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.equal(manifest.start_url, './index.html');
  for (const icon of manifest.icons) assert.ok(existsSync(new URL(`../${icon.src}`, import.meta.url)), `${icon.src} がありません`);
});

// ---------- 公開するときの、一覧と版 ----------

const HTML = '<link rel="stylesheet" href="./assets/index-abc.css"><script type="module" src="./assets/index-abc.js"></script>';
const OLD_HTML = '<h1>前の版</h1>';
const SITE = {
  'sw.js': sw, 'index.html': HTML, 'manifest.json': '{}', 'icon-192.png': 'icon',
  'assets/index-abc.js': 'app', 'assets/index-abc.css': 'body{}', 'assets/index-abc.js.map': '{}',
  'assets/forms-abc.js': 'forms', // 小さなかたまりは、今までどおり先読みする
  'assets/avatar3d-abc.js': 'three', 'assets/body-abc.glb': 'glb', 'assets/form-body-abc.glb': 'form glb', 'assets/still-front-abc.webp': 'webp',
  'old/index.html': OLD_HTML, 'old/assets/index-old.js': 'old app',
};

/** ビルドの結果を一時フォルダに作り、公開の処理をする。changes で中身を変える（null はファイルなし） */
async function publish(t, changes = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'gymapp-sw-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const files = Object.fromEntries(Object.entries({ ...SITE, ...changes }).filter(([, body]) => body !== null));
  for (const [name, body] of Object.entries(files)) {
    await mkdir(dirname(join(dir, name)), { recursive: true });
    await writeFile(join(dir, name), body);
  }
  const result = await finalizeServiceWorker(dir);
  return { ...result, files, source: await readFile(join(dir, 'sw.js'), 'utf8') };
}

test('ビルドしたファイルを先読みし、同じ中身なら同じ版にする', async t => {
  const a = await publish(t);
  const b = await publish(t);
  assert.equal(a.version, b.version);
  assert.match(a.version, /^gymapp-[0-9a-f]{12}$/);
  assert.match(a.source, new RegExp(`const CACHE_NAME = '${a.version}'`));
  assert.doesNotMatch(a.source, /const CACHE_NAME = 'gymapp-dev'/);
  for (const url of ['./', './index.html', './manifest.json', './icon-192.png', './assets/index-abc.js', './assets/index-abc.css', './assets/forms-abc.js']) {
    assert.ok(a.assets.includes(url), `${url} を先読みしていません`);
  }
});

test('3D の体・静止画の体は先読みせず、別の一覧（HEAVY）に入れる', async t => {
  const { assets, heavy } = await publish(t);
  assert.deepEqual(heavy, ['./assets/avatar3d-abc.js', './assets/body-abc.glb', './assets/form-body-abc.glb', './assets/still-front-abc.webp']);
  for (const url of heavy) assert.ok(!assets.includes(url), `${url} を先読みしています`);
});

test('前の版（old/）は、先読みせず、別の一覧（OLD）に入れる。ソースマップ（.map）は、どれにも入れない', async t => {
  const { assets, heavy, old } = await publish(t);
  assert.deepEqual(old, ['./old/', './old/assets/index-old.js', './old/index.html']);
  assert.deepEqual([...assets, ...heavy].filter(url => url.startsWith('./old')), []);
  assert.deepEqual([...assets, ...heavy, ...old].filter(url => url.endsWith('.map')), []);
});

test('公開するファイルの内容が変わると版も変わる（ソースマップだけなら変わらない）', async t => {
  const base = await publish(t);
  assert.notEqual((await publish(t, { 'assets/index-abc.js': 'changed app' })).version, base.version);
  assert.notEqual((await publish(t, { 'old/index.html': '<h1>直した前の版</h1>' })).version, base.version);
  assert.equal((await publish(t, { 'assets/index-abc.js.map': '{"x":1}' })).version, base.version);
});

test('index.html が参照するファイルが足りなければ公開を止める', async t => {
  await assert.rejects(publish(t, { 'index.html': '<script type="module" src="./assets/missing.js"></script>' }), /assets\/missing\.js が公開するファイルにありません/);
});

test('index.html が 3D を最初に読むなら、公開を止める（開くのが遅くなる）', async t => {
  await assert.rejects(publish(t, { 'index.html': `${HTML}<link rel="modulepreload" href="./assets/avatar3d-abc.js">` }), /avatar3d-abc\.js を、最初に読もうとしています/);
});

// ---------- 端末での動き ----------

/** 端末に入れて、有効にする */
async function start(source, options) {
  const worker = runServiceWorker(source, options);
  await worker.fire('install');
  await worker.fire('activate');
  return worker;
}
const text = async res => (await res).text();
const open = (worker, path) => worker.get(path, { navigate: true });

test('入れたあとは、圏外でも開ける', async t => {
  const { source, files } = await publish(t);
  const worker = await start(source, { files });
  worker.online = false;
  assert.equal(await text(open(worker, './')), HTML);
  assert.equal(await text(open(worker, './index.html?from=home')), HTML, '? が付いていても開ける');
  assert.equal(await text(worker.get('./assets/index-abc.js')), 'app');
});

test('古い版のキャッシュだけを消す。同じ住所のほかのアプリ（maney-app など）のキャッシュは残す', async t => {
  const caches = new FakeCacheStorage();
  const others = ['money-app-111111111111', 'maney-share', 'workbox-x'];
  for (const name of ['gymapp-v6', 'gymapp-0123456789ab', ...others]) await caches.open(name);
  const { source, files, version } = await publish(t);
  await start(source, { files, caches });
  assert.deepEqual((await caches.keys()).sort(), [version, ...others].sort());
});

test('3D は、使ったときに gymapp-heavy に入れ、次からは通信しない。版が変わっても取り直さない', async t => {
  const first = await publish(t);
  const worker = await start(first.source, { files: first.files });
  assert.deepEqual(worker.calls.filter(url => first.heavy.includes(url)), [], '入れたときには読まない');
  assert.equal(await text(worker.get('./assets/body-abc.glb')), 'glb');
  assert.deepEqual(await worker.caches.list('gymapp-heavy'), ['./assets/body-abc.glb']);
  assert.ok(!(await worker.caches.list(first.version)).includes('./assets/body-abc.glb'), '版のキャッシュには入れない');

  // アプリだけが新しくなった版（3D のファイルは同じ）
  const second = await publish(t, { 'assets/index-abc.js': 'new app' });
  assert.notEqual(second.version, first.version);
  const next = await start(second.source, { files: second.files, caches: worker.caches });
  assert.deepEqual(await next.caches.list(first.version), [], '前の版のキャッシュは消える');
  next.calls.length = 0;
  next.online = false;
  assert.equal(await text(next.get('./assets/body-abc.glb')), 'glb', '圏外でも出る');
  assert.deepEqual(next.calls, []);
});

test('今の一覧にない 3D（作り直して名前が変わったもの）だけを消す', async t => {
  const first = await publish(t);
  const worker = await start(first.source, { files: first.files });
  await worker.get('./assets/body-abc.glb');
  await worker.get('./assets/avatar3d-abc.js');
  const second = await publish(t, { 'assets/body-abc.glb': null, 'assets/body-def.glb': 'new glb' });
  const next = await start(second.source, { files: second.files, caches: worker.caches });
  assert.deepEqual(await next.caches.list('gymapp-heavy'), ['./assets/avatar3d-abc.js']);
});

test('3D が読めなかったとき（圏外・404）は、キャッシュに入れない', async t => {
  const { source, files } = await publish(t);
  const worker = await start(source, { files: { ...files, 'assets/body-abc.glb': null } });
  assert.equal((await worker.get('./assets/body-abc.glb')).status, 404);
  worker.online = false;
  assert.equal((await worker.get('./assets/avatar3d-abc.js')).type, 'error');
  assert.deepEqual(await worker.caches.list('gymapp-heavy'), []);
});

// ---------- 前の版（old/） ----------

/** 前の版を入れるキャッシュの名前（中身が変わると、名前も変わる） */
const oldCache = async worker => (await worker.caches.keys()).find(name => name.startsWith('gymapp-old'));

test('前の版は、有効になったあとに裏で入れる。圏外で初めて開いても動く', async t => {
  const { source, files, old } = await publish(t);
  const worker = await start(source, { files });
  assert.deepEqual(worker.calls.filter(url => url.startsWith('./old')), [], '有効になるまでの間は、待たせない');
  await worker.post({ type: 'check-files' }); // ページが起動のたびに頼む
  assert.deepEqual(await worker.caches.list(await oldCache(worker)), old);
  worker.online = false;
  assert.equal(await text(open(worker, './old/')), OLD_HTML);
  assert.equal(await text(open(worker, './old/index.html?x=1')), OLD_HTML);
  assert.equal(await text(worker.get('./old/assets/index-old.js')), 'old app');
});

test('前の版は、新しい版が出ても残る。前の版そのものを直したときだけ、取り直す', async t => {
  const first = await publish(t);
  const worker = await start(first.source, { files: first.files });
  await worker.post({ type: 'check-files' });

  const second = await publish(t, { 'assets/index-abc.js': 'new app' });
  const next = await start(second.source, { files: second.files, caches: worker.caches });
  next.calls.length = 0;
  await next.post({ type: 'check-files' });
  assert.deepEqual(next.calls, [], '取り直さない');
  next.online = false;
  assert.equal(await text(open(next, './old/')), OLD_HTML);

  const third = await publish(t, { 'old/index.html': '<h1>直した前の版</h1>' });
  const last = await start(third.source, { files: third.files, caches: worker.caches });
  await last.post({ type: 'check-files' });
  last.online = false;
  assert.equal(await text(open(last, './old/')), '<h1>直した前の版</h1>');
  assert.equal((await last.caches.keys()).filter(name => name.startsWith('gymapp-old')).length, 1, '古いほうは残さない');
});

test('前の版が取れなくても、新しい版には影響しない', async t => {
  const { source, files, version, assets } = await publish(t);
  const worker = await start(source, { files: { ...files, 'old/assets/index-old.js': null } });
  await worker.post({ type: 'check-files' }); // 例外を出さない
  assert.deepEqual(await worker.caches.list(await oldCache(worker)), [], 'そろわなければ、半端に入れない');
  assert.deepEqual(await worker.caches.list(version), [...assets].sort());
  worker.online = false;
  assert.equal(await text(open(worker, './')), HTML);
});

test('まだ入れていない前の版を圏外で開いたら、新しい版の画面ではなく、案内を出す（場所が違うので、部品が読めず真っ白になる）', async t => {
  const { source, files } = await publish(t);
  const worker = await start(source, { files });
  worker.online = false;
  const res = await open(worker, './old/');
  const body = await res.text();
  assert.match(res.headers.get('Content-Type'), /text\/html/);
  assert.match(body, /通信/);
  assert.match(body, /href="\.\.\/"/, '新しい版にもどれる');
  assert.doesNotMatch(body, /index-abc\.js/);
});

// ---------- 足りないファイルの取り直し ----------

test('キャッシュが消されていたら、起動のときに足りないものだけ取り直す（同じ住所の別のアプリの更新で消されることがある）', async t => {
  const { source, files, version, assets } = await publish(t);
  const worker = await start(source, { files });
  await worker.post({ type: 'check-files' });
  worker.calls.length = 0;
  await worker.post({ type: 'check-files' });
  assert.deepEqual(worker.calls, [], 'そろっていれば、通信しない');

  const cache = await worker.caches.open(version);
  await cache.delete('./assets/index-abc.js');
  await worker.post({ type: 'check-files' });
  assert.deepEqual(worker.calls, ['./assets/index-abc.js'], '足りないものだけ');

  for (const name of await worker.caches.keys()) await worker.caches.delete(name); // 全部消された
  await worker.post({ type: 'check-files' });
  assert.deepEqual(await worker.caches.list(version), [...assets].sort());
  worker.online = false;
  assert.equal(await text(open(worker, './')), HTML);
  assert.equal(await text(open(worker, './old/')), OLD_HTML);
});

test('取り直すときに、サーバーがもう次の版になっていたら、混ぜて入れない（次の版の Service Worker に任せる）', async t => {
  const { source, version } = await publish(t);
  const next = await publish(t, { 'index.html': HTML.replaceAll('abc', 'def'), 'assets/index-abc.js': null, 'assets/index-def.js': 'new', 'assets/index-abc.css': null, 'assets/index-def.css': 'x' });
  const worker = runServiceWorker(source, { files: next.files });
  await worker.post({ type: 'check-files' });
  assert.deepEqual(await worker.caches.list(version), []);
});

test('圏外で頼まれても、何も壊さない', async t => {
  const { source, files, version, assets } = await publish(t);
  const worker = await start(source, { files });
  worker.online = false;
  await worker.post({ type: 'check-files' });
  await worker.post({ type: 'ほかの知らせ' });
  assert.deepEqual(await worker.caches.list(version), [...assets].sort());
});

test('Supabase と Google の通信には触らない（毎回通信。古い記録を出さないため）', async t => {
  const { source, files, version, assets } = await publish(t);
  const worker = await start(source, { files });
  await worker.get('https://xxxx.supabase.co/rest/v1/gym_sets');
  await worker.get('https://accounts.google.com/x');
  assert.deepEqual(await worker.caches.list(version), [...assets].sort());
  assert.ok(worker.calls.includes('https://xxxx.supabase.co/rest/v1/gym_sets'));
});
