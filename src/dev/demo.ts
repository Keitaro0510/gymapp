// 架空の記録で、本物のアプリをそのまま動かす（開発用。npm run dev の /demo.html）。
// サーバーの代わりは src/dev/fake-supabase.ts。本物の Supabase には通信しない。端末の保存（localStorage）にも触らない（読み込み直すと、最初にもどる）
//
//   /demo.html                         今日の画面から
//   /demo.html?tab=log                 タブを選んで開く（today・log・calendar・analysis）
//   /demo.html?open=settings           重ねて開く画面も開く。続けて開くときは , で区切る
//       settings / exercises / exercise:ベンチプレス / recap:month / recap:year / menu / menu:chest / muscle:chest / form:ベンチプレス
//   /demo.html?data=empty              記録も種目もない（はじめて使う人）
//   /demo.html?net=offline             通信できない（端末に写しはある）
//   /demo.html?net=conflict            別の端末が種目を変えたことにする（種目を変えて保存すると、ぶつかった知らせが出る）
//   /demo.html?login=none              ログイン画面
// コンソールの demo.server・demo.goTab・demo.openOverlay で、いろいろな場面を作れる
import type { Rows } from '../data.ts';
import type { Muscle } from '../muscles.ts';
import type { MenuTarget } from '../coach/types.ts';
import type { Overlay, Tab } from '../navigation.ts';
import { FAKE_USER, FakeSupabase, fakeSession } from './fake-supabase.ts';
import { makeFixture } from './fixture.ts';

const q = new URLSearchParams(location.search);
const now = new Date();
const rows: Rows = q.get('data') === 'empty' ? {} : makeFixture(now);
const server = new FakeSupabase(rows);

// 端末の保存は、メモリに差し替える（同じ住所で動かす、ほかのものとまざらないように）
const memory = new Map<string, string>();
const storage: Storage = {
  get length() { return memory.size; },
  clear: () => memory.clear(),
  getItem: k => memory.get(k) ?? null,
  key: i => [...memory.keys()][i] ?? null,
  removeItem: k => { memory.delete(k); },
  setItem: (k, v) => { memory.set(k, String(v)); },
};
Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
if (q.get('login') !== 'none') storage.setItem('money-app-auth', JSON.stringify(fakeSession(Math.floor(Date.now() / 1000) + 3600)));

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const request = new Request(input, init);
  if (new URL(request.url).origin === location.origin) return realFetch(request);
  await new Promise(resolve => setTimeout(resolve, 120)); // 通信の間合い
  if (server.offline) throw new TypeError('Failed to fetch');
  const res = server.handle({ method: request.method, url: request.url, body: await request.text() });
  if (!res) { console.error('偽の Supabase が知らない通信:', request.method, request.url); throw new TypeError('Failed to fetch'); }
  return new Response(res.status === 204 ? null : JSON.stringify(res.json), { status: res.status, headers: res.headers });
};

const { state } = await import('../state.ts');
const nav = await import('../navigation.ts');
if (q.get('net') === 'offline') {
  // 前に読み込んだ写しがある端末にしておく
  storage.setItem(`gym:${FAKE_USER.id}:v1:server`, JSON.stringify({ rows: server.tables, epoch: 1, loadedAt: now.toISOString() }));
  server.offline = true;
}
await import('../main.tsx');

/** 'exercise:ベンチプレス' などの書き方を、重ねて開く画面にする */
function overlayOf(text: string): Overlay | null {
  const [kind = '', arg = ''] = text.split(':');
  switch (kind) {
    case 'settings': case 'exercises': return { kind };
    case 'exercise': return { kind, id: state.exerciseInfos.find(e => e.name === arg)?.id ?? state.exerciseInfos[0]?.id ?? '' };
    case 'recap': {
      const year = arg === 'year';
      return { kind, period: year ? 'year' : 'month', start: `${now.getFullYear()}-${year ? '01' : String(now.getMonth() + 1).padStart(2, '0')}-01` };
    }
    case 'menu': return { kind, part: (arg || undefined) as MenuTarget | undefined };
    case 'muscle': return { kind, muscle: (arg || 'chest') as Muscle };
    case 'form': return { kind, ex: arg || 'ベンチプレス' };
    default: return null;
  }
}

if (q.get('login') !== 'none') {
  while (!state.remoteReady && !server.offline) await new Promise(resolve => setTimeout(resolve, 30));
  if (q.get('net') === 'conflict') for (const w of server.tables.gym_exercises ?? []) server.editElsewhere('gym_exercises', w.id, {});
  const tab = q.get('tab');
  if (tab) nav.goTab(tab as Tab);
  for (const text of (q.get('open') ?? '').split(',')) {
    const o = text && overlayOf(text);
    if (o) nav.openOverlay(o);
  }
}
Object.assign(window, { demo: { server, state, ...nav } });
