// 版の名前。リポジトリでは「gymapp-dev」のまま手で変えない。
// 公開するときに scripts/finalize-sw.mjs が、版と、ビルドしたファイルの一覧（ASSETS・HEAVY・OLD）を入れる。
// アプリのファイルが変わったときだけ版が変わり、端末のキャッシュが新しくなる
const CACHE_NAME = 'gymapp-dev';
// 置き換えていない（手元で開いた）ときは、キャッシュより通信を先に見る（直したファイルがすぐ出るように）
const DEV = CACHE_NAME.endsWith('-dev');

// 新しい版: 入れるときに全部先読みする（圏外でも開けるように）
const ASSETS = [
  './',
  './index.html',
  './manifest.json'
];

// 3D の体など、大きくて、めったに変わらないもの: 先読みせず、使ったときに入れる。アプリの版が変わっても取り直さない
const HEAVY = [];
const HEAVY_CACHE = 'gymapp-heavy';

// 前の版（old/）: 新しい版を待たせないように、有効になったあとに裏で入れる。公開するときに、名前の最後に中身の指紋が付く（前の版を直したら変わる）
const OLD = [];
const OLD_CACHE = 'gymapp-old';

const here = path => new URL(path, self.location.href).href;
const HOME = here('./');
const OLD_HOME = here('./old/');
const HEAVY_URLS = new Set(HEAVY.map(here));

// 指紋付きモジュールの <script> は Origin 付きで読まれるが、先読みしたときは Origin がない。
// サーバーが Vary: Origin を返すと別のものと見なされてオフラインで読めなくなるので、Vary は見ない
const MATCH = { ignoreVary: true };

// 新しい版のファイルは、ブラウザが覚えている分（GitHub Pages は10分）を使わず、必ずサーバーから取り直す
const fresh = url => new Request(url, { cache: 'reload' });

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS.map(fresh))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    // 自分の古い版（gymapp- で始まるもの）だけを消す。同じ住所にある maney-app のキャッシュには触らない
    const keep = [CACHE_NAME, HEAVY_CACHE, OLD_CACHE];
    for (const name of await caches.keys()) {
      if (name.startsWith('gymapp-') && !keep.includes(name)) await caches.delete(name);
    }
    // 3D は、作り直して名前が変わったものだけを消す
    if (await caches.has(HEAVY_CACHE)) {
      const heavy = await caches.open(HEAVY_CACHE);
      for (const { url } of await heavy.keys()) if (!HEAVY_URLS.has(url)) await heavy.delete(url);
    }
    await self.clients.claim();
  })());
});

/** 一覧のうち、足りないものだけを取ってくる。全部そろわなければ、何も入れない（サーバーがもう次の版なら、混ぜない） */
async function fill(cacheName, urls) {
  if (!urls.length) return;
  const cache = await caches.open(cacheName);
  const have = new Set((await cache.keys()).map(request => request.url));
  const missing = urls.filter(url => !have.has(here(url)));
  if (missing.length) await cache.addAll(missing.map(fresh));
}

// ページが、起動のたびに頼んでくる（src/bootstrap.ts）:
// - 足りないファイルを取り直す（同じ住所にある別のアプリの更新で、キャッシュが消されることがある）
// - 前の版を裏で入れる
// 別々に試す。前の版が取れなくても、新しい版には影響しない
self.addEventListener('message', e => {
  if (e.data?.type !== 'check-files') return;
  e.waitUntil(Promise.allSettled([fill(CACHE_NAME, ASSETS), fill(OLD_CACHE, OLD)]));
});

/** 前の版がまだ入っていないのに、圏外で開いたとき。新しい版の index.html を返すと、場所が違って部品が読めず、真っ白になる */
const oldOffline = () => new Response(`<!DOCTYPE html>
<html lang="ja"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>筋トレ記録</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:20px;padding:24px;box-sizing:border-box;background:#04122e;color:#f3f8ff;font:16px/1.7 -apple-system,system-ui,sans-serif;text-align:center">
<p style="margin:0">前の版は、まだこの端末に入っていません。<br>通信できるときに、もう一度開いてください。</p>
<a href="../" style="display:grid;place-items:center;min-height:52px;padding:0 28px;border:1px solid rgba(210,232,255,.55);border-radius:26px;color:inherit;text-decoration:none;font-weight:600">新しい版にもどる</a>
</body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

async function answer(e, url) {
  const { request } = e;
  const page = request.mode === 'navigate';
  if (DEV) {
    // ブラウザが覚えている分も、サーバーに確かめ直す（no-cache）。ページを開くときは、そのまま読む
    return fetch(page ? request : new Request(request.url, { cache: 'no-cache' }))
      .catch(async () => await caches.match(request, MATCH) || Response.error());
  }

  const isOld = url.startsWith(OLD_HOME);
  const cacheName = isOld ? OLD_CACHE : HEAVY_URLS.has(url) ? HEAVY_CACHE : CACHE_NAME;
  // ページは、? の付いた場所（ログインから戻ったときなど）でも同じもの。? は外して探し、外して入れる
  const key = page ? url : request;
  const cached = await caches.match(key, { ...MATCH, cacheName });
  if (cached) return cached;
  try {
    const res = await fetch(request);
    if (res.status === 200) {
      const copy = res.clone();
      e.waitUntil(caches.open(cacheName).then(cache => cache.put(key, copy)).catch(() => {})); // 端末がいっぱいで入れられなくても、画面には出す
    }
    return res;
  } catch {
    // 圏外で、端末にもない。ページを開くときだけ、代わりのものを出す（画像やスクリプトの代わりにはしない）
    if (!page) return Response.error();
    if (isOld) return oldOffline();
    return await caches.match('./index.html', { ...MATCH, cacheName: CACHE_NAME }) || Response.error();
  }
}

self.addEventListener('fetch', e => {
  const url = e.request.url.split(/[?#]/, 1)[0];
  // このアプリのファイルの読み込みだけを受ける。Supabase・Google のログインには触らない（毎回通信。古い記録を出さないため）
  if (e.request.method !== 'GET' || !url.startsWith(HOME)) return;
  e.respondWith(answer(e, url));
});
