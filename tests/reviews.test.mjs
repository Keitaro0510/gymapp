// Claude の週の講評を読む所（src/reviews.ts）のテスト。
// 大事なのは、表がまだない・圏外・壊れた行のどれでも、だまって null か、前に読めた分になること（記録の画面をじゃましない）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadReview, savedReview } from '../src/reviews.ts';

const USER = 'user-1';
const NOW = new Date(2026, 10, 12, 19, 30); // 2026年11月12日（木）。今週は 11/9 から
const LAST_WEEK = { week_start: '2026-11-02', body: '先週は3日できました。' };
const lastWeek = { weekStart: '2026-11-02', body: '先週は3日できました。' };

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { getItem: k => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)); }, removeItem: k => { map.delete(k); }, all: () => Object.fromEntries(map) };
}
/** 読み込みにだけ答える、偽の Supabase。answer は { data, error } か、投げる関数 */
function fakeSupa(answer) {
  const asked = [];
  const query = {
    select(columns) { asked.push(['select', columns]); return query; },
    order(column, options) { asked.push(['order', column, options]); return query; },
    limit(n) { asked.push(['limit', n]); return Promise.resolve().then(() => (typeof answer === 'function' ? answer() : answer)); },
  };
  return { asked, from(table) { asked.push(['from', table]); return query; } };
}
const rows = (...data) => fakeSupa({ data, error: null });
const missing = () => fakeSupa({ data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.gym_reviews' in the schema cache" }, status: 404 });
const offline = () => fakeSupa(() => { throw new TypeError('Failed to fetch'); });

test('いちばん新しい週の講評を読み、端末に覚える', async () => {
  const storage = fakeStorage(), supa = rows(LAST_WEEK);
  assert.deepEqual(await loadReview(supa, USER, { now: NOW, storage }), lastWeek);
  assert.deepEqual(supa.asked, [['from', 'gym_reviews'], ['select', 'week_start,body'], ['order', 'week_start', { ascending: false }], ['limit', 4]]);
  assert.deepEqual(savedReview(USER, { now: NOW, storage }), lastWeek);
  assert.deepEqual(Object.keys(storage.all()), ['gym:user-1:review']);
});

test('届いた順にかかわらず、新しい週を選ぶ', async () => {
  const older = { week_start: '2026-10-31', body: '前の前の週' };
  assert.deepEqual(await loadReview(rows(older, LAST_WEEK), USER, { now: NOW, storage: null }), lastWeek);
});

test('表がまだない（404）・圏外では、だまって null', async () => {
  for (const supa of [missing(), offline()]) {
    const storage = fakeStorage();
    assert.equal(await loadReview(supa, USER, { now: NOW, storage }), null);
    assert.deepEqual(storage.all(), {});
  }
});

test('読めなかったときは、前に読めた分を返す', async () => {
  const storage = fakeStorage();
  await loadReview(rows(LAST_WEEK), USER, { now: NOW, storage });
  assert.deepEqual(await loadReview(offline(), USER, { now: NOW, storage }), lastWeek);
  assert.deepEqual(await loadReview(missing(), USER, { now: NOW, storage }), lastWeek);
});

test('読めて、講評が1つもなければ、覚えた分も消す', async () => {
  const storage = fakeStorage();
  await loadReview(rows(LAST_WEEK), USER, { now: NOW, storage });
  assert.equal(await loadReview(rows(), USER, { now: NOW, storage }), null);
  assert.deepEqual(storage.all(), {});
});

test('2週間より前のもの・先の週のものは出さない', async () => {
  const at = (week_start, now = NOW) => loadReview(rows({ week_start, body: '文' }), USER, { now, storage: null });
  assert.equal(await at('2026-10-26'), null);
  assert.equal((await at('2026-10-29'))?.weekStart, '2026-10-29'); // ちょうど14日前
  assert.equal((await at('2026-11-09'))?.weekStart, '2026-11-09'); // 今週（日曜の夜に届く）
  assert.equal(await at('2026-11-16'), null);
  // 日曜の夕方（次の講評が届く前）でも、先週の分はまだ出る
  assert.equal((await at('2026-11-02', new Date(2026, 10, 15, 18))).weekStart, '2026-11-02');
});

test('覚えた分も、2週間たったら出さない', async () => {
  const storage = fakeStorage();
  await loadReview(rows(LAST_WEEK), USER, { now: NOW, storage });
  const later = new Date(2026, 10, 17, 9);
  assert.equal(savedReview(USER, { now: later, storage }), null);
  assert.equal(await loadReview(offline(), USER, { now: later, storage }), null);
});

test('形のおかしい行は飛ばす', async () => {
  const odd = [null, { week_start: '2026-11-02' }, { week_start: '2026-11-02', body: '  \n ' }, { week_start: 'きのう', body: '文' }, { week_start: 20261102, body: '文' }];
  assert.equal(await loadReview(rows(...odd), USER, { now: NOW, storage: null }), null);
  assert.deepEqual(await loadReview(rows(...odd, { week_start: '2026-11-02', body: '  文です。\n' }), USER, { now: NOW, storage: null }), { weekStart: '2026-11-02', body: '文です。' });
  assert.equal(await loadReview(fakeSupa({ data: null, error: null }), USER, { now: NOW, storage: null }), null);
});

test('覚える場所が使えない・壊れているときも、止まらない', async () => {
  const broken = { getItem: () => { throw new Error('使えません'); }, setItem: () => { throw new Error('いっぱいです'); }, removeItem: () => { throw new Error('使えません'); } };
  assert.deepEqual(await loadReview(rows(LAST_WEEK), USER, { now: NOW, storage: broken }), lastWeek);
  assert.equal(await loadReview(rows(), USER, { now: NOW, storage: broken }), null);
  assert.equal(savedReview(USER, { now: NOW, storage: broken }), null);
  for (const text of ['{', 'null', '3', '{"weekStart":"2026-11-02"}', '{"weekStart":"2026-11-02","body":7}'])
    assert.equal(savedReview(USER, { now: NOW, storage: fakeStorage({ 'gym:user-1:review': text }) }), null);
});

test('ほかの人の分は読まない', async () => {
  const storage = fakeStorage();
  await loadReview(rows(LAST_WEEK), USER, { now: NOW, storage });
  assert.equal(savedReview('user-2', { now: NOW, storage }), null);
});
