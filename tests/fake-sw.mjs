// sw.js を、偽のブラウザ（キャッシュ・通信）の中で動かす道具。Service Worker のテストだけが使う
import vm from 'node:vm';

export const SCOPE = 'https://app.example/gymapp/';
const abs = input => new URL(typeof input === 'string' ? input : input.url, SCOPE).href;
const short = url => url.replace(SCOPE, './');

class FakeCache {
  #entries = new Map(); // URL → Response
  #storage;
  constructor(storage) { this.#storage = storage; }
  async match(req) { return this.#entries.get(abs(req))?.clone(); }
  async put(req, res) { this.#entries.set(abs(req), res); }
  async delete(req) { return this.#entries.delete(abs(req)); }
  async keys() { return [...this.#entries.keys()].map(url => ({ url })); }
  /** 本物と同じで、1つでも取れなければ何も入れない */
  async addAll(reqs) {
    const got = await Promise.all(reqs.map(async req => {
      const res = await this.#storage.fetch(req);
      if (!res.ok) throw new TypeError(`${abs(req)} を取れません（${res.status}）`);
      return [req, res];
    }));
    for (const [req, res] of got) await this.put(req, res);
  }
}

/** 端末のキャッシュ。版が変わっても残る（同じ住所の maney-app のキャッシュも、同じ場所にある） */
export class FakeCacheStorage {
  #caches = new Map();
  fetch = async () => { throw new TypeError('圏外'); };
  async open(name) {
    if (!this.#caches.has(name)) this.#caches.set(name, new FakeCache(this));
    return this.#caches.get(name);
  }
  async has(name) { return this.#caches.has(name); }
  async keys() { return [...this.#caches.keys()]; }
  async delete(name) { return this.#caches.delete(name); }
  async match(req, { cacheName } = {}) {
    for (const [name, cache] of this.#caches) {
      const hit = (!cacheName || name === cacheName) && await cache.match(req);
      if (hit) return hit;
    }
    return undefined;
  }
  /** テスト用: その名前のキャッシュに入っているもの（スコープからの相対のパス。キャッシュがなければ空） */
  async list(name) {
    if (!this.#caches.has(name)) return [];
    return (await this.#caches.get(name).keys()).map(r => short(r.url)).sort();
  }
}

/**
 * Service Worker を1つ動かす。source は sw.js の中身、files はサーバーにあるファイル（相対のパス → 中身）。
 * online を false にすると圏外になる。calls に、サーバーへ取りに行った場所がたまる
 */
export function runServiceWorker(source, { files = {}, caches = new FakeCacheStorage() } = {}) {
  const listeners = {};
  /** waitUntil に渡されたもの（中で足されたものも）が全部終わるまで待つ */
  const settle = async waits => { for (let i = 0; i < waits.length; i++) await waits[i]; };
  const sw = {
    online: true, calls: [], caches, files,
    /** install・activate。どちらも、終わるまでページの読み込みが待たされる */
    async fire(type) {
      const waits = [];
      listeners[type]?.({ waitUntil: p => waits.push(p) });
      await settle(waits);
    },
    /** ページからの postMessage */
    async post(data) {
      const waits = [];
      listeners.message?.({ data, waitUntil: p => waits.push(p) });
      await settle(waits);
    },
    /** ページからの読み込み。navigate はページを開くとき */
    async get(path, { navigate = false } = {}) {
      let answer;
      const waits = [];
      const request = navigate
        ? { url: abs(path), method: 'GET', mode: 'navigate' } // new Request では mode に navigate を入れられない
        : new Request(abs(path));
      listeners.fetch({ request, respondWith: p => { answer = p; }, waitUntil: p => waits.push(p) });
      const res = await (answer ?? fetch(request)); // respondWith しなければ、ブラウザがそのまま通信する
      await settle(waits);
      return res;
    },
  };
  const fetch = async req => {
    if (!sw.online) throw new TypeError('圏外');
    const url = abs(req);
    sw.calls.push(short(url));
    const path = url.replace(SCOPE, '').split('?')[0];
    const body = sw.files[path === '' || path.endsWith('/') ? `${path}index.html` : path];
    return body === undefined || body === null ? new Response('', { status: 404 }) : new Response(body, { status: 200 });
  };
  caches.fetch = fetch;
  class SwRequest extends Request {
    constructor(input, init) { super(typeof input === 'string' ? abs(input) : input, init); }
  }
  const self = {
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting() {}, clients: { claim() {} }, registration: { scope: SCOPE }, location: new URL('sw.js', SCOPE),
  };
  vm.runInNewContext(source, { self, caches, fetch, Request: SwRequest, Response, URL, Set, Promise, console });
  return sw;
}
