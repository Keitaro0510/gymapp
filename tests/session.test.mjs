// 入力中の記録（src/session.ts）のテスト。ジムでアプリが閉じられても失わないための、いちばん大事な部品
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { initSync, flushOutbox, loadRemote } from '../src/sync.ts';
import { state } from '../src/state.ts';
import {
  addRest, discardDraft, draftStore, draftUnsavedStore, finishInfo, finishWorkout, initSession, isStaleDraft, loadDraft, logSet,
  removePlanItem, removeSet, selectExercise, setPlan, skipRest, startRest, updateSet,
} from '../src/session.ts';

const EMPTY = { v: 1, startedAt: null, sets: [], plan: [], ex: null, rest: null };
const KEY = 'gym:u1:draft', BROKEN = 'gym:u1:draft-broken';
const MIN = 60e3, HOUR = 3600e3;
const T0 = new Date(2026, 11, 28, 19).getTime();

/** 読み込みと apply_op だけの、偽の Supabase */
function fakeSupabase() {
  const tables = { gym_exercises: [{ id: 'e1', name: 'ベンチ', position: 0, deleted_at: null, updated_at: '2026-11-01T00:00:00Z' }], gym_workouts: [], gym_sets: [] };
  const sv = {
    tables, down: false,
    from(table) {
      const query = {
        select: () => query, order: () => query,
        range: async (from, to) => ({ data: tables[table].slice(from, to + 1), error: null, count: tables[table].length }),
        maybeSingle: async () => ({ data: { epoch: 1 }, error: null }),
      };
      return query;
    },
    async rpc(_fn, { op }) {
      if (sv.down) throw new TypeError('Failed to fetch');
      const rows = op.changes.map(c => {
        tables[c.table].push({ id: c.id, ...c.row, updated_at: '2026-12-28T00:00:00Z' });
        return { table: c.table, id: c.id, action: c.action, updated_at: '2026-12-28T00:00:00Z' };
      });
      return { data: { status: 'applied', op_id: op.id, rows }, error: null, status: 200 };
    },
  };
  return sv;
}
function fakeStorage() {
  const map = new Map();
  return {
    map, full: false, // full: 容量がいっぱい（書くと例外）
    getItem: k => map.get(k) ?? null,
    setItem(k, v) { if (this.full) throw new DOMException('full', 'QuotaExceededError'); map.set(k, String(v)); },
    removeItem: k => { map.delete(k); },
  };
}

let sv, storage, ui, n;
beforeEach(async () => {
  sv = fakeSupabase(); storage = fakeStorage(); n = 0;
  ui = { banners: [], showBanner(msg) { this.banners.push(msg); }, hideBanner() {}, renderCurrentSection() {}, updateSyncStatus() {}, downloadJson() {} };
  initSync({ supa: sv, ui, storagePrefix: 'gym:', storage, newId: () => `id-${++n}`, now: () => new Date(T0) });
  Object.assign(state, { workouts: [], exercises: [], server: null, outbox: [], currentUser: { id: 'u1' }, remoteReady: false, loadingRemote: false, sending: false, sendBlocked: null });
  initSession({ storage });
  await loadRemote();
  loadDraft();
});

const saved = () => JSON.parse(storage.map.get(KEY) ?? 'null');
/** アプリが閉じられて、開き直したところ */
const reopen = () => { initSession({ storage }); loadDraft(); };
const bench = (kg, reps, now = T0, more = {}) => logSet({ ex: 'ベンチ', kg, reps, restSec: 90, ...more }, now);
const setsOf = d => d.sets.map(s => [s.ex, s.kg, s.reps]);
const item = (ex, more = {}) => ({ ex, sets: 3, kg: 60, reps: 8, repsHi: 10, restSec: 150, reason: '前回 8・8・7回。あと1回ずつ', change: 'same', seconds: 600, ...more });
async function drain() {
  for (let i = 0; i < 50 && state.sending; i++) await new Promise(r => setTimeout(r, 0));
  await flushOutbox();
}

test('セットを記録すると、すぐ端末に保存され、経過時間と休憩が始まる', () => {
  assert.deepEqual(draftStore.get(), EMPTY);
  const s = bench(60, 8, T0, { rpe: 8.5, note: 'よい' });
  assert.deepEqual(s, { id: s.id, ex: 'ベンチ', kg: 60, reps: 8, rpe: 8.5, note: 'よい', at: T0 });
  assert.deepEqual(draftStore.get(), { ...EMPTY, startedAt: T0, sets: [s], ex: 'ベンチ', rest: { startedAt: T0, endsAt: T0 + 90e3 } });
  assert.deepEqual(saved(), draftStore.get());
  const next = bench(60, 7, T0 + 3 * MIN, { restSec: 0 });
  assert.notEqual(next.id, s.id);
  assert.deepEqual([draftStore.get().startedAt, draftStore.get().rest], [T0, null], '経過時間は最初のセットから。休憩0秒なら始めない');
});

test('どの操作でも、画面に知らせる前に保存され、いつ閉じても続きから戻る', () => {
  let undo = null;
  const steps = [
    () => setPlan([item('ベンチ'), item('フライ'), item('腕')]), () => bench(60, 8), () => bench(60, 7, T0 + MIN, { rpe: 9 }),
    () => updateSet(draftStore.get().sets[1].id, { kg: 62.5, reps: 6, rpe: null, note: '重い ' }),
    () => { undo = removeSet(draftStore.get().sets[0].id); }, () => undo(),
    () => selectExercise('フライ'), () => removePlanItem('フライ'), () => startRest(60, T0), () => addRest(15, T0), () => addRest(-15, T0), () => skipRest(),
    () => { undo = discardDraft(); }, () => undo(), () => draftStore.set(d => ({ ...d, ex: 'スクワット' })), () => selectExercise(null),
  ];
  const seen = [];
  const stop = draftStore.subscribe(() => { seen.push(JSON.stringify(saved() ?? EMPTY) === JSON.stringify(draftStore.get())); });
  steps.forEach((step, i) => {
    const before = seen.length;
    step();
    assert.equal(seen.length, before + 1, `${i}: 1回だけ知らせる`);
    const now = draftStore.get();
    reopen();
    assert.deepEqual(draftStore.get(), now, `${i}: 開き直しても同じ`);
    seen.length = before + 1;
  });
  stop();
  assert.ok(seen.every(Boolean), '知らせた時点で、もう端末に書いてある');
});

test('保存が壊れていても落ちない。空から始め、元の文字は残す', () => {
  const texts = ['', '{', 'null', '[]', '7', '"x"', '{}', '{"v":2,"sets":[]}', '{"v":1}', '{"v":1,"sets":"x"}', '{"v":1,"startedAt":1,"sets":{"0":1},"plan":[],"ex":null,"rest":null}'];
  for (const text of texts) {
    storage.map.set(KEY, text);
    storage.map.delete(BROKEN);
    reopen();
    assert.deepEqual(draftStore.get(), EMPTY, text);
    assert.equal(storage.map.get(BROKEN), text, '元の文字を残す');
    assert.equal(storage.map.get(KEY), text, '次に変えるまで、元の場所も消さない');
  }
  bench(60, 8);
  assert.equal(saved().sets.length, 1, 'そのあとは、ふつうに使える');
  assert.equal(storage.map.get(BROKEN), texts[texts.length - 1]);
});

test('一部だけ壊れているときは、使えるセットを残す', () => {
  const ok = bench(60, 8), good = saved();
  const bad = [{ ...ok, id: 'b1', kg: 'x' }, { ...ok, id: 'b2', reps: 0 }, { ...ok, id: 'b3', at: null }, { ...ok, id: 'b4', kg: -1 }, null, 3, { ...ok, id: 7 }, { ...ok, id: 'b5', ex: '' }];
  const text = JSON.stringify({ ...good, startedAt: 'x', sets: [...bad, { ...ok, id: 'ok2', rpe: 'つらい', note: 5 }, ok, ok], plan: [item('ベンチ'), { ex: 'x' }], ex: 3, rest: { startedAt: 1 } });
  storage.map.set(KEY, text);
  reopen();
  const d = draftStore.get();
  assert.deepEqual(d.sets, [{ ...ok, id: 'ok2', rpe: null, note: '' }, ok], '同じ id が2つあれば1つにする');
  assert.deepEqual([d.startedAt, d.plan, d.ex, d.rest], [T0, [item('ベンチ')], null, null]);
  assert.equal(storage.map.get(BROKEN), text);
});

test('壊れていなければ、draft-broken は作らない', () => {
  setPlan([item('ベンチ')]);
  bench(62.5, 8, T0, { rpe: 8, note: 'a' });
  reopen();
  assert.equal(storage.map.has(BROKEN), false);
});

test('端末に書けなくても、画面の中では動く。書けていないことが分かり、書けるようになれば保存される', () => {
  storage.full = true;
  bench(60, 8);
  assert.equal(draftStore.get().sets.length, 1);
  assert.equal(draftUnsavedStore.get(), true);
  storage.full = false;
  bench(60, 7);
  assert.equal(draftUnsavedStore.get(), false);
  assert.equal(saved().sets.length, 2, '書けなかった分も、次に一緒に保存される');
  initSession({ storage: null }); // localStorage がない
  loadDraft();
  bench(60, 8);
  assert.equal(draftStore.get().sets.length, 1);
  const deny = () => { throw new DOMException('no', 'SecurityError'); };
  initSession({ storage: { getItem: deny, setItem: deny, removeItem: deny } });
  loadDraft();
  bench(60, 8);
  assert.equal(draftStore.get().sets.length, 1);
  initSession(); // Node には localStorage がない
  loadDraft();
  assert.deepEqual(draftStore.get(), EMPTY);
});

test('終える: RPE とメモを含めて保存され、入力中の記録は空になる', async () => {
  setPlan([item('ベンチ')]);
  bench(60, 8, T0, { rpe: 8.5, note: '  よい ' });
  logSet({ ex: '懸垂', kg: 0, reps: 10, restSec: 90 }, T0 + 5 * MIN);
  assert.equal(finishWorkout(T0 + 30 * MIN), true);
  assert.deepEqual(draftStore.get(), EMPTY);
  assert.equal(storage.map.has(KEY), false);
  assert.equal(state.workouts.length, 1);
  await drain();
  const [w] = sv.tables.gym_workouts;
  assert.equal(w.performed_at, new Date(T0 + 30 * MIN).toISOString());
  assert.equal(w.duration_sec, 1800);
  assert.deepEqual(sv.tables.gym_sets.map(s => [s.kg, s.reps, s.rpe, s.note, s.position]), [[60, 8, 8.5, 'よい', 0], [0, 10, null, '', 1]]);
  assert.equal(finishWorkout(T0 + 31 * MIN), false, 'もう一度押しても、二重に保存しない');
  assert.equal(state.outbox.length, 0);
});

test('圏外で終えても、送信待ちとして端末に残り、入力中の記録は空になる', async () => {
  sv.down = true;
  bench(60, 8);
  assert.equal(finishWorkout(T0 + MIN), true);
  assert.equal(JSON.parse(storage.map.get('gym:u1:v1:outbox')).length, 1);
  assert.equal(storage.map.has(KEY), false);
  await drain();
  assert.equal(state.outbox.length, 1);
});

test('保存できなかったら、入力中の記録は残る', () => {
  bench(60, 8);
  const before = draftStore.get();
  state.server = null; // まだサーバーから読み込めていない
  assert.equal(finishWorkout(T0 + MIN), false);
  assert.deepEqual(draftStore.get(), before);
  assert.deepEqual(saved(), before);
  assert.match(ui.banners.at(-1), /保存できません/);
  assert.equal(state.outbox.length, 0);
});

test('保存したあとの画面の描き直しで失敗しても、保存済みとして空にする（二重に保存しない）', () => {
  bench(60, 8);
  ui.renderCurrentSection = () => { throw new Error('描けない'); };
  assert.equal(finishWorkout(T0 + MIN), true);
  assert.equal(state.outbox.length, 1);
  assert.deepEqual(draftStore.get(), EMPTY);
  assert.equal(finishWorkout(T0 + MIN), false);
  assert.equal(state.outbox.length, 1);
});

test('容量がいっぱいで送信待ちを書けなかったら、入力中の記録を消して空いたところに、もう一度書く', () => {
  sv.down = true;
  bench(60, 8);
  const { setItem } = storage;
  storage.setItem = function (k, v) { // 入力中の記録が残っている間は、書けない
    if (k.endsWith('outbox') && storage.map.has(KEY)) throw new DOMException('full', 'QuotaExceededError');
    setItem.call(this, k, v);
  };
  assert.equal(finishWorkout(T0 + MIN), true);
  assert.equal(JSON.parse(storage.map.get('gym:u1:v1:outbox')).length, 1);
});

test('終える日時と所要時間: 3時間以内なら今まで。過ぎていたら最後のセットまで', () => {
  const d = (...ats) => ({ ...EMPTY, startedAt: ats[0] ?? null, sets: ats.map((at, i) => ({ id: `s${i}`, ex: 'a', kg: 1, reps: 1, rpe: null, note: '', at })) });
  const info = (draft, now) => { const r = finishInfo(draft, now); return [r.at.getTime() - T0, r.durationSec]; };
  const two = d(T0, T0 + 40 * MIN);
  assert.deepEqual(info(two, T0 + 50 * MIN), [50 * MIN, 3000]);
  assert.deepEqual(info(two, T0 + 40 * MIN + 3 * HOUR), [40 * MIN + 3 * HOUR, 13200], 'ちょうど3時間は、まだ「今」');
  assert.deepEqual(info(two, T0 + 40 * MIN + 3 * HOUR + 1), [40 * MIN, 2400]);
  assert.deepEqual(info(two, T0 + 30 * HOUR), [40 * MIN, 2400]);
  // 昨日の続きを今日やった: 空いた14時間は数えない
  const resumed = d(T0, T0 + 30 * MIN, T0 + 14 * HOUR, T0 + 14 * HOUR + 20 * MIN);
  assert.deepEqual(info(resumed, T0 + 14 * HOUR + 25 * MIN), [14 * HOUR + 25 * MIN, 55 * 60]);
  assert.deepEqual(info(d(T0, T0 + 3 * HOUR), T0 + 3 * HOUR + MIN), [3 * HOUR + MIN, 60], 'セットの間がちょうど3時間なら、数えない');
  assert.deepEqual(info(d(T0, T0 + 3 * HOUR - 1), T0 + 3 * HOUR - 1)[1], 10800);
  assert.deepEqual(info(d(T0), T0 + 5 * HOUR), [0, null], '1セットだけで時間が分からなければ、未計測');
  assert.deepEqual(info(EMPTY, T0), [0, null]);
  assert.deepEqual(info(d(T0, T0 + 10 * MIN), T0 - HOUR)[1], 600, '時計が戻っても、負にならない');
  const shuffled = { ...two, sets: [...two.sets].reverse() };
  assert.deepEqual(info(shuffled, T0 + 50 * MIN), [50 * MIN, 3000]);
  assert.equal(info(d(...Array.from({ length: 30 }, (_, i) => T0 + i * HOUR)), T0 + 29 * HOUR)[1], null, '24時間を超えたら未計測（DB に入らない）');
});

test('置き忘れた入力: 最後のセットから3時間以上。その日の記録として保存できる', () => {
  assert.equal(isStaleDraft(draftStore.get(), T0), false, 'セットがなければ、置き忘れではない');
  setPlan([item('ベンチ')]);
  assert.equal(isStaleDraft(draftStore.get(), T0 + 99 * HOUR), false);
  bench(60, 8);
  bench(60, 7, T0 + 10 * MIN);
  assert.equal(isStaleDraft(draftStore.get(), T0 + 10 * MIN + 3 * HOUR - 1), false);
  assert.equal(isStaleDraft(draftStore.get(), T0 + 10 * MIN + 3 * HOUR), true);
  assert.equal(finishWorkout(T0 + 20 * HOUR), true);
  assert.equal(new Date(state.workouts[0].date).getTime(), T0 + 10 * MIN, '次の日に保存しても、やった日の記録になる');
  assert.equal(state.workouts[0].durationSec, 600);
});

test('セットを消して戻す: 元の位置に戻る。2回押しても増えない', () => {
  const start = () => { discardDraft(); return [8, 7, 6].map((reps, i) => bench(60, reps, T0 + i * MIN)); };
  const reps = () => draftStore.get().sets.map(s => s.reps);
  for (const s of start()) {
    const undo = removeSet(s.id);
    assert.equal(reps().length, 2);
    undo();
    undo();
    assert.deepEqual(reps(), [8, 7, 6]);
  }
  // 2つ消してから、別のセットを足して、いろいろな順に戻す
  for (const [first, second] of [[0, 1], [1, 0], [1, 2], [2, 1], [0, 2], [2, 0]]) for (const flip of [false, true]) {
    const sets = start();
    const undos = [removeSet(sets[first].id), removeSet(sets[second].id)];
    bench(60, 5, T0 + 9 * MIN);
    if (flip) undos.reverse();
    undos.forEach(undo => undo());
    assert.deepEqual(reps(), [8, 7, 6, 5], JSON.stringify([first, second, flip]));
  }
  const [x, y] = [start(), bench(60, 5, T0 - HOUR)]; // 途中で端末の時計が戻った
  removeSet(y.id)();
  removeSet(x[0].id)();
  assert.deepEqual(reps(), [8, 7, 6, 5]);
  start();
  const [late, early] = [bench(60, 3, T0 + HOUR), bench(60, 2, T0)];
  removeSet(late.id)();
  assert.deepEqual(draftStore.get().sets.slice(-2).map(s => s.id), [late.id, early.id], '時計が戻っていても、入力した順のまま');
  assert.equal(removeSet('ない'), null);
});

test('最後の1セットを消すと、経過時間と休憩も戻る。取り消せば、それも戻る', () => {
  const s = bench(60, 8);
  const before = draftStore.get();
  const undo = removeSet(s.id);
  assert.deepEqual([draftStore.get().startedAt, draftStore.get().rest], [null, null]);
  undo();
  assert.deepEqual(draftStore.get(), before);
});

test('保存したあとで、前に消したセットの「元に戻す」を押しても、次の記録に混ざらない', () => {
  const s = bench(60, 8);
  bench(60, 7);
  const undo = removeSet(s.id);
  finishWorkout(T0 + MIN);
  undo();
  assert.deepEqual(draftStore.get(), EMPTY);
});

test('セットを直す。使えない値はエラーにして、元のまま', () => {
  const s = bench(60, 8, T0, { rpe: 8, note: 'a' });
  updateSet(s.id, { kg: 62.499999, reps: 7 });
  assert.deepEqual(draftStore.get().sets[0], { ...s, kg: 62.5, reps: 7 }, 'ほかの項目は変わらない');
  updateSet(s.id, { ex: 'フライ', rpe: null, note: '途中 ' });
  assert.deepEqual(draftStore.get().sets[0], { ...s, ex: 'フライ', kg: 62.5, reps: 7, rpe: null, note: '途中 ' }, '入力の途中の空白を消さない');
  const before = draftStore.get();
  for (const patch of [{ kg: NaN }, { kg: -1 }, { kg: 10000 }, { reps: 0 }, { reps: 1.5 }, { reps: NaN }]) assert.throws(() => updateSet(s.id, patch), undefined, JSON.stringify(patch));
  assert.throws(() => bench(NaN, 8));
  assert.throws(() => bench(60, 0));
  updateSet('ない', { reps: 3 });
  assert.equal(draftStore.get(), before);
});

test('自重（0kg）・名前のない種目・範囲の外の RPE', () => {
  const s = logSet({ ex: '', kg: 0, reps: 12, rpe: 11, restSec: NaN }, T0);
  assert.deepEqual([s.ex, s.kg, s.rpe, draftStore.get().rest], ['カスタム', 0, null, null]);
  assert.equal(finishWorkout(T0 + MIN), true);
});

test('メニュー: 最初の種目を選ぶ。入力済みのセットは消さない。外したら次の種目へ', () => {
  bench(60, 8);
  setPlan([item('フライ'), item('腕'), item('肩')]);
  assert.deepEqual([draftStore.get().ex, setsOf(draftStore.get())], ['フライ', [['ベンチ', 60, 8]]]);
  removePlanItem('腕');
  assert.deepEqual([draftStore.get().ex, draftStore.get().plan.map(i => i.ex)], ['フライ', ['フライ', '肩']]);
  removePlanItem('フライ');
  assert.equal(draftStore.get().ex, '肩');
  removePlanItem('肩');
  assert.deepEqual([draftStore.get().ex, draftStore.get().plan], [null, []]);
  setPlan([item('a'), item('b')]);
  selectExercise('b');
  removePlanItem('b');
  assert.equal(draftStore.get().ex, 'a', '最後の種目を外したら、その前の種目へ');
  selectExercise('c');
  setPlan([]);
  assert.equal(draftStore.get().ex, 'c', '空のメニューなら、選んでいる種目はそのまま');
});

test('休憩: 足す・引く・飛ばす。0以下になったら終わり', () => {
  const rest = () => { const r = draftStore.get().rest; return r && [r.startedAt - T0, r.endsAt - T0]; };
  startRest(90, T0);
  assert.deepEqual(rest(), [0, 90e3]);
  addRest(30, T0 + 10e3);
  assert.deepEqual(rest(), [0, 120e3]);
  addRest(-15, T0 + 20e3);
  assert.deepEqual(rest(), [0, 105e3]);
  addRest(-60, T0 + 50e3);
  assert.equal(rest(), null);
  addRest(-15, T0);
  assert.equal(rest(), null, '休憩していないときの−は、何もしない');
  addRest(30, T0 + 60e3);
  assert.deepEqual(rest(), [60e3, 90e3], '休憩していないときの＋は、今から');
  addRest(30, T0 + 200e3);
  assert.deepEqual(rest(), [200e3, 230e3], '終わったあとの＋も、今から');
  skipRest();
  assert.equal(rest(), null);
  startRest(0, T0);
  startRest(NaN, T0);
  assert.equal(rest(), null);
});

test('捨てて、元に戻す。そのあとに入力した分も残る', () => {
  setPlan([item('ベンチ')]);
  bench(60, 8);
  const before = draftStore.get();
  const undo = discardDraft();
  assert.deepEqual(draftStore.get(), EMPTY);
  assert.equal(storage.map.has(KEY), false);
  undo();
  assert.deepEqual(draftStore.get(), before);
  removeSet(before.sets[0].id);
  undo();
  assert.equal(draftStore.get().sets.length, 0, '2回目は何もしない');
  bench(60, 8);
  const again = discardDraft();
  bench(20, 10, T0 + 9 * MIN);
  again();
  assert.deepEqual(setsOf(draftStore.get()), [['ベンチ', 60, 8], ['ベンチ', 20, 10]]);
  assert.equal(draftStore.get().startedAt, T0);
  assert.equal(draftStore.get().plan.length, 1);
});

test('ログアウトしても、入力中の記録は消えない。同じ人が入り直せば、続きから', () => {
  bench(60, 8);
  Object.assign(state, { currentUser: null, server: null, outbox: [], workouts: [] });
  assert.equal(draftStore.get().sets.length, 1);
  bench(60, 7); // ログアウト中の入力も、その人の場所に残す
  assert.equal(saved().sets.length, 2);
  assert.equal(finishWorkout(T0 + MIN), false);
  assert.equal(draftStore.get().sets.length, 2);
  loadDraft();
  assert.equal(draftStore.get().sets.length, 2);
  state.currentUser = { id: 'u1' };
  loadDraft();
  assert.equal(draftStore.get().sets.length, 2);
});

test('別の人が入ったら、混ぜない。前の人の分は残っている', () => {
  bench(40, 10);
  const undoDiscard = discardDraft();
  const undo = removeSet(bench(60, 8).id);
  bench(65, 5);
  state.currentUser = { id: 'u2' };
  loadDraft();
  assert.deepEqual(draftStore.get(), EMPTY);
  undo();
  undoDiscard();
  assert.deepEqual(draftStore.get(), EMPTY, '前の人の「元に戻す」は効かない');
  bench(20, 10);
  assert.equal(JSON.parse(storage.map.get('gym:u2:draft')).sets.length, 1);
  state.currentUser = { id: 'u1' };
  loadDraft();
  assert.deepEqual(setsOf(draftStore.get()), [['ベンチ', 65, 5]]);
});

test('読み込む前に入力しても、保存してある分を上書きしない', () => {
  bench(60, 8);
  initSession({ storage }); // 開き直して、loadDraft の前
  bench(60, 7, T0 + MIN);
  assert.deepEqual(draftStore.get().sets.map(s => s.reps), [8, 7]);
  assert.equal(saved().sets.length, 2);
  // ログインが分かる前の入力は、分かったときに合わせる
  initSession({ storage });
  state.currentUser = null;
  bench(60, 6, T0 + 2 * MIN);
  assert.equal(draftUnsavedStore.get(), true);
  state.currentUser = { id: 'u1' };
  loadDraft();
  assert.deepEqual(draftStore.get().sets.map(s => s.reps), [8, 7, 6]);
  assert.equal(saved().sets.length, 3);
  assert.equal(draftUnsavedStore.get(), false);
});

test('ログイン（maney-app と共通）や、ほかの保存には触らない', () => {
  const others = { 'money-app-auth': '{"access_token":"x"}', gw: '[]', gw_ex: '[]', gw_rest_sec: '90' };
  for (const [k, v] of Object.entries(others)) storage.map.set(k, v);
  bench(60, 8);
  discardDraft()();
  finishWorkout(T0 + MIN);
  for (const [k, v] of Object.entries(others)) assert.equal(storage.map.get(k), v);
});

test('置き忘れた入力があるときに組んだメニューは、その入力を保存しても捨てても、新しく始める分として残る', () => {
  const later = T0 + 5 * HOUR, names = () => draftStore.get().plan.map(i => i.ex);
  for (const clear of [() => finishWorkout(later), () => discardDraft()]) {
    bench(60, 8);
    setPlan([item('フライ'), item('腕')], later);
    clear();
    assert.deepEqual([setsOf(draftStore.get()), names(), draftStore.get().ex, draftStore.get().startedAt], [[], ['フライ', '腕'], 'フライ', null]);
    discardDraft();
    assert.deepEqual(draftStore.get(), EMPTY);
  }
  // 入力の途中（置き忘れではない）に組んだメニューは、終えたら終わり
  bench(60, 8);
  setPlan([item('フライ')], T0 + MIN);
  finishWorkout(T0 + 2 * MIN);
  assert.deepEqual(draftStore.get(), EMPTY);
  // 置き忘れた入力の続きを記録したら、そのトレーニングのメニューになる
  bench(60, 8);
  setPlan([item('フライ')], later);
  bench(60, 7, later + MIN);
  finishWorkout(later + 2 * MIN);
  assert.deepEqual(draftStore.get(), EMPTY);
});
