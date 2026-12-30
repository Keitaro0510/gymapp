// ログインと起動の流れ（src/auth.ts）。圏外で、ログインの期限（1時間）が切れていても、端末の記録で始められること
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { initAuth, loadData, savedUserFrom } from '../src/auth.ts';
import { state } from '../src/state.ts';
import { withoutAnonymousAccess } from '../src/supa.ts';
import { initSync } from '../src/sync.ts';

mock.method(console, 'warn', () => {});
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const user = { id: 'u1', email: 'a@example.com' };
const server = { rows: { gym_exercises: [{ id: 'e1', name: 'ベンチプレス', position: 0, deleted_at: null, updated_at: 'x' }], gym_workouts: [], gym_sets: [] }, epoch: 1, loadedAt: 'x' };

let calls, saved, session, emit, online, loads;
/** getSession の答えを、あとから決められる */
let answer;
function setup({ savedUser = null, stored = { 'gym:u1:v1:server': server } } = {}) {
  calls = [];
  saved = savedUser;
  online = false;
  loads = 0;
  session = new Promise(resolve => { answer = s => { resolve(s); return tick(); }; });
  Object.assign(state, { server: null, outbox: [], workouts: [], exercises: [], exerciseInfos: [], currentUser: null, remoteReady: false, loadingRemote: false, sending: false, sendBlocked: null });
  const query = { order: () => query, range: async () => { loads++; return online ? { data: [], error: null, count: 0 } : { data: null, error: { message: 'Failed to fetch' } }; } };
  const supa = {
    auth: {
      getSession: async () => ({ data: { session: await session }, error: null }),
      onAuthStateChange(fn) { emit = (event, s) => { fn(event, s); return tick(); }; },
    },
    from: () => ({ select: () => ({ ...query, maybeSingle: async () => ({ data: null, error: null }) }) }),
    rpc: async () => { throw new TypeError('Failed to fetch'); },
  };
  const none = () => {};
  initSync({
    supa, storagePrefix: 'gym:', storage: { getItem: k => (stored[k] ? JSON.stringify(stored[k]) : null), setItem: none },
    ui: { showBanner: none, hideBanner: none, renderCurrentSection: none, updateSyncStatus: none, downloadJson: none },
  });
  initAuth({
    supa, savedUser: () => saved,
    ui: {
      showLogin: () => calls.push('login'), hideLogin: u => calls.push('app:' + u.id), renderFirst: () => calls.push('first:' + state.exercises.length),
      updateSyncStatus: none, afterSync: () => calls.push('after'),
    },
  });
}
beforeEach(() => setup());

test('端末にログインが残っていれば、期限の更新を待たずに、端末の記録で始める', async () => {
  setup({ savedUser: user });
  void loadData();
  await tick();
  assert.deepEqual(calls.slice(0, 2), ['app:u1', 'first:1'], 'getSession がまだ返っていなくても、記録が出る');
});

test('圏外で更新できなくても（ログインは端末に残っている）、ログイン画面にもどさない', async () => {
  setup({ savedUser: user });
  void loadData();
  await tick();
  await answer(null);
  assert.ok(!calls.includes('login'));
  assert.equal(state.currentUser.id, 'u1');
});

test('ログインが本当に切れていたら（端末のログインが消えた）、ログイン画面を出す。記録は画面から消す', async () => {
  setup({ savedUser: user });
  void loadData();
  await tick();
  saved = null; // Supabase の部品が、使えなくなったログインを消した
  await answer(null);
  assert.equal(calls.at(-1), 'login');
  assert.equal(state.currentUser, null);
  assert.deepEqual(state.exercises, []);
});

test('はじめから、ログインしていなければログイン画面', async () => {
  void loadData();
  await answer(null);
  assert.deepEqual(calls, ['login']);
});

test('Google からもどってきたとき（端末にはまだ残っていない）は、読み終えてから1回だけ始める', async () => {
  void loadData();
  await answer({ user });
  await emit('SIGNED_IN', { user });
  assert.deepEqual(calls.filter(c => c.startsWith('app')), ['app:u1']);
});

test('続けて getSession が同じ人を返しても、二度は始めない', async () => {
  setup({ savedUser: user });
  void loadData();
  await tick();
  await answer({ user });
  await emit('SIGNED_IN', { user });
  assert.deepEqual(calls.filter(c => c.startsWith('app')), ['app:u1']);
});

test('別の人でログインし直していたら、その人で始め直す', async () => {
  setup({ savedUser: user });
  void loadData();
  await tick();
  await answer({ user: { id: 'u2' } });
  assert.deepEqual(calls.filter(c => c.startsWith('app')), ['app:u1', 'app:u2']);
  assert.equal(state.currentUser.id, 'u2');
});

test('ログアウト（maney-app で）したらログイン画面。もう一度ログインしたら始める', async () => {
  setup({ savedUser: user });
  void loadData();
  await tick();
  await emit('SIGNED_OUT', null); // 始めの読み込みの途中でも受ける
  assert.equal(calls.at(-1), 'login');
  assert.equal(state.currentUser, null);
  await emit('SIGNED_IN', { user });
  assert.equal(calls.filter(c => c === 'app:u1').length, 2);
});

test('圏外で始めたあと、期限の更新ができたら、読み込み直す（送れていない記録も送る）', async () => {
  setup({ savedUser: user });
  void loadData();
  await tick();
  await answer(null);
  const before = loads;
  online = true;
  await emit('TOKEN_REFRESHED', { user });
  await tick();
  assert.ok(loads > before);
  assert.equal(state.remoteReady, true);
  const after = loads;
  await emit('TOKEN_REFRESHED', { user });
  await tick();
  assert.equal(loads, after, '足りないものがなければ、読み直さない');
});

test('savedUserFrom: 端末に残っているログインの状態から、人を読む。形が違えば null', () => {
  assert.equal(savedUserFrom(JSON.stringify({ access_token: 'a', refresh_token: 'r', user })).id, 'u1');
  for (const text of [null, '', 'こわれている', '{}', JSON.stringify({ user }), JSON.stringify({ refresh_token: 'r', user: {} })]) assert.equal(savedUserFrom(text), null, String(text));
});

test('ログインを更新できていない間は、ログインなしの鍵で読み書きしない（サーバーに断られて「この変更を捨てる」と出さないため）', async () => {
  const sent = [];
  const send = withoutAnonymousAccess('public-key', async url => { sent.push(url); return new Response(); });
  const headers = token => ({ headers: { Authorization: `Bearer ${token}` } });
  await assert.rejects(send('https://x.example/rest/v1/rpc/apply_op', headers('public-key')), /Failed to fetch/);
  await send('https://x.example/rest/v1/rpc/apply_op', headers('user-token'));
  await send('https://x.example/auth/v1/token', headers('public-key')); // ログインと更新は、この鍵で行う
  assert.deepEqual(sent, ['https://x.example/rest/v1/rpc/apply_op', 'https://x.example/auth/v1/token']);
});
