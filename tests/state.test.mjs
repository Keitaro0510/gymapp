// 状態の入れ物（src/state.ts）の、変更の知らせ。React の画面は、この知らせで描き直す（src/react/use-app-state.ts）
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { getVersion, notifyChange, state, subscribe } from '../src/state.ts';
import { commit, initSync, loadRemote, newId } from '../src/sync.ts';
import { saveWorkoutChanges } from '../src/gym-rows.ts';

mock.method(console, 'log', () => {});

// 知らせはマイクロタスクで届くので、1回待つ
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

/** 知らせの回数を数える。終わったら stop() で解除する */
function counter() {
  let count = 0;
  const stop = subscribe(() => { count++; });
  return { get count() { return count; }, stop };
}

test('初期状態は、読み込む前（サーバーの写しなし・記録なし）。入力中のセットは持たない（src/session.ts が持つ）', () => {
  assert.equal(state.server, null);
  assert.deepEqual(state.outbox, []);
  assert.deepEqual(state.workouts, []);
  assert.ok(!('sets' in state) && !('now' in state));
});

test('項目に代入すると、版の番号がすぐ上がり、知らせは今の処理が終わってから届く', async () => {
  const c = counter();
  try {
    const v = getVersion();
    state.workouts = [];
    assert.equal(getVersion(), v + 1);
    assert.equal(c.count, 0);
    await tick();
    assert.equal(c.count, 1);
  } finally { c.stop(); }
});

test('同じ処理の中の代入は、まとめて1回だけ知らせる。同じ値の代入では知らせない', async () => {
  const c = counter();
  try {
    const v = getVersion();
    state.workouts = [];
    state.exerciseInfos = [];
    state.partsByName = new Map();
    state.sending = false; // 同じ値
    assert.equal(getVersion(), v + 3);
    await tick();
    assert.equal(c.count, 1);
  } finally { c.stop(); }
});

test('中身だけ変えたときは、notifyChange() で知らせる。解除したら、もう届かない', async () => {
  const c = counter();
  state.partsByName.set('テスト', { primary: 'chest', secondary: [] });
  await tick();
  assert.equal(c.count, 0);
  notifyChange();
  await tick();
  assert.equal(c.count, 1);
  c.stop();
  notifyChange();
  await tick();
  assert.equal(c.count, 1);
  state.partsByName = new Map();
});

test('読み込んだとき・保存したときに知らせが届き、そのときには新しい記録が入っている', async () => {
  const tables = { gym_exercises: [], gym_workouts: [], gym_sets: [] };
  const supa = {
    rpc: async (_fn, { op }) => ({ data: { status: 'applied', rows: op.changes.map(ch => ({ table: ch.table, id: ch.id, updated_at: '2026-11-05T00:00:00Z' })) }, error: null, status: 200 }),
    from(table) {
      if (table === 'sync_state') return { select: () => ({ maybeSingle: async () => ({ data: { epoch: 1 }, error: null }) }) };
      const q = { order: () => q, range: async () => ({ data: tables[table], error: null, count: 0 }) };
      return { select: () => q };
    },
  };
  const none = () => {};
  const store = new Map();
  initSync({
    supa, storagePrefix: 'test:', storage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) },
    ui: { showBanner: none, hideBanner: none, renderCurrentSection: none, updateSyncStatus: none, downloadJson: none },
  });
  state.currentUser = { id: 'u1' };
  const seen = [];
  const stop = subscribe(() => seen.push(state.workouts.length));
  try {
    await loadRemote();
    assert.ok(seen.length > 0, '読み込んだら知らせが届く');
    seen.length = 0;
    const sets = [{ ex: 'ベンチプレス', kg: 60, reps: 10, rpe: null, note: '' }];
    assert.equal(commit(rows => saveWorkoutChanges(rows, sets, new Date('2026-11-05T09:00:00+09:00'), newId)), true);
    await tick();
    assert.equal(seen[0], 1, '最初の知らせの時点で、保存した記録が入っている');
  } finally { stop(); state.currentUser = null; }
});
