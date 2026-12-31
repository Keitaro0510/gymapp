// 入力中の記録（今日のセット・メニュー・経過時間・休憩）。ジムで iPhone がアプリを閉じても失わないように、変えるたびに端末に保存する。
// - 変える道は change の1つだけ。先に端末に書いてから、画面に知らせる
// - 保存する場所はユーザーごと（userKey('draft')）。ログアウトしても消さず、別の人の分とは混ぜない
// - 読めない保存は、元の文字を userKey('draft-broken') に残して、使える分から始める（なければ空から）
// - 端末に書けなくても、画面の中では動く（draftUnsavedStore が true になる）
// - 終えるとき（finishWorkout）は、送信待ちに入ったのを確かめてから空にする
import type { MenuItem } from './coach/types.ts';
import { round2 } from './coach/history.ts';
import { assertSet, durationValue, rpeValue, saveWorkoutChanges } from './gym-rows.ts';
import { state } from './state.ts';
import { createStore, type Store } from './store.ts';
import { commit, flushOutbox, loadStored, newId, store as storeSynced, userKey } from './sync.ts';
import type { SetEntry } from './types.ts';

export interface DraftSet {
  id: string;
  ex: string;
  /** 0 は自重 */
  kg: number;
  reps: number;
  rpe: number | null;
  note: string;
  /** 記録した時刻（ミリ秒） */
  at: number;
}
export interface Rest { startedAt: number; endsAt: number }
export interface Draft {
  v: 1;
  /** 最初のセットを記録した時刻 */
  startedAt: number | null;
  sets: readonly DraftSet[];
  plan: readonly MenuItem[];
  /** いま選んでいる種目 */
  ex: string | null;
  rest: Rest | null;
}

/** 最後のセットからこれだけたったら、置き忘れた入力とみなす。セットの間がこれだけ空いた所は、所要時間に数えない */
const LONG_PAUSE_MS = 3 * 3600e3;
const NO_NAME = 'カスタム';
const EMPTY: Draft = { v: 1, startedAt: null, sets: [], plan: [], ex: null, rest: null };

type SessionStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
function browserStorage(): SessionStorage | null {
  try { return globalThis.localStorage ?? null; } catch { return null; } // 端末の設定で使えないとき
}

let storage = browserStorage();
/** いま持っている記録の、保存する場所（ログアウトのあとも、その人の場所に書く）。まだ読み込んでいなければ null */
let key: string | null = null;
/** 終えた回数。終えたあとで、前のセットの「元に戻す」が次の記録に混ざらないように使う */
let finished = 0;
const current = createStore<Draft>(EMPTY);

/** 入力中の記録。変えるのは下の関数で（set で変えても、同じように保存される） */
export const draftStore: Store<Draft> = {
  get: current.get,
  subscribe: current.subscribe,
  set(next) { change(typeof next === 'function' ? next : () => next); },
};
/** 入力中の記録が、端末に保存できていない（容量がいっぱいなど）。閉じると消えるので、画面で知らせる */
export const draftUnsavedStore: Store<boolean> = createStore(false);

/** 保存する場所を決めて、開いた直後の状態に戻す（テスト用。アプリでは、読み込んだときの localStorage を使う） */
export function initSession(deps: { storage?: SessionStorage | null } = {}): void {
  storage = deps.storage === undefined ? browserStorage() : deps.storage;
  key = null;
  current.set(EMPTY);
  draftUnsavedStore.set(false);
}

// ===== 保存と読み込み =====

const isEmpty = (d: Draft): boolean => !d.sets.length && !d.plan.length && d.startedAt === null && d.ex === null && d.rest === null;

function change(next: (draft: Draft) => Draft): void {
  loadDraft(); // 読み込む前に入力しても、保存してある分を上書きしない
  const before = current.get();
  const after = next(before);
  if (after === before) return;
  save(after);
  current.set(after);
}

function save(draft: Draft): void {
  let ok = false;
  try {
    if (key && storage) {
      if (isEmpty(draft)) storage.removeItem(key);
      else storage.setItem(key, JSON.stringify(draft));
      ok = true;
    }
  } catch (e) { console.warn('入力中の記録を、端末に保存できませんでした:', e); }
  draftUnsavedStore.set(!ok && !isEmpty(draft));
}

/** 端末に残っている入力中の記録を読む。ログインしたあとに1回呼ぶ（同じ人で何度呼んでも、今の入力は変わらない） */
export function loadDraft(): void {
  let next: string, broken: string;
  if (!state.currentUser) return;
  try { next = userKey('draft'); broken = userKey('draft-broken'); } catch { return; } // initSync の前
  if (next === key) return;
  const typed = key === null ? current.get() : EMPTY; // ログインが分かる前に入力した分
  key = next;
  const stored = read(next, broken);
  if (isEmpty(typed)) {
    draftUnsavedStore.set(false);
    current.set(stored);
    return;
  }
  const both = joined(stored, typed);
  save(both);
  current.set(both);
}

function read(from: string, broken: string): Draft {
  let text: string | null = null;
  try { text = storage?.getItem(from) ?? null; } catch { /* 端末の設定で使えないとき */ }
  if (text === null) return EMPTY;
  const { draft, whole } = parseDraft(text);
  if (!whole) {
    console.warn('入力中の記録に、読めない所がありました。元の文字を残します');
    try { storage?.setItem(broken, text); } catch { /* 残せなくても、使える分で続ける */ }
  }
  return draft;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v: unknown): v is number => Number.isFinite(v);
const isRest = (v: unknown): v is Rest => isObject(v) && isTime(v.startedAt) && isTime(v.endsAt);
const isItem = (v: unknown): v is MenuItem => isObject(v) && typeof v.ex === 'string' && typeof v.reason === 'string' && typeof v.change === 'string'
  && [v.sets, v.kg, v.reps, v.repsHi, v.restSec, v.seconds].every(n => Number.isFinite(n));
function isSet(v: unknown): v is DraftSet {
  if (!isObject(v) || typeof v.id !== 'string' || !v.ex || typeof v.ex !== 'string' || !isTime(v.at)) return false;
  try { assertSet(v as unknown as DraftSet); return true; } catch { return false; }
}

/** 保存した文字から、使える分を取り出す。whole は、捨てた所も直した所もないか */
function parseDraft(text: string): { draft: Draft; whole: boolean } {
  let v: unknown;
  try { v = JSON.parse(text); } catch { v = null; }
  if (!isObject(v) || v.v !== EMPTY.v || !Array.isArray(v.sets)) return { draft: EMPTY, whole: false };
  const sets = v.sets.filter(isSet)
    .filter((s, i, all) => all.findIndex(o => o.id === s.id) === i)
    .map(s => ({ id: s.id, ex: s.ex, kg: s.kg, reps: s.reps, rpe: rpeValue(s.rpe), note: typeof s.note === 'string' ? s.note : '', at: s.at }));
  const draft: Draft = {
    v: 1,
    startedAt: isTime(v.startedAt) ? v.startedAt : sets.length ? Math.min(...sets.map(s => s.at)) : null,
    sets,
    plan: Array.isArray(v.plan) ? v.plan.filter(isItem) : [],
    ex: typeof v.ex === 'string' ? v.ex : null,
    rest: isRest(v.rest) ? v.rest : null,
  };
  return { draft, whole: JSON.stringify(draft) === JSON.stringify(v) };
}

/** 2つの入力中の記録を1つに合わせる（later は、earlier のあとに入力した分） */
function joined(earlier: Draft, later: Draft): Draft {
  const ids = new Set(earlier.sets.map(s => s.id));
  return {
    v: 1,
    startedAt: earlier.startedAt ?? later.startedAt,
    sets: [...earlier.sets, ...later.sets.filter(s => !ids.has(s.id))],
    plan: later.plan.length ? later.plan : earlier.plan,
    ex: later.ex ?? earlier.ex,
    rest: later.rest ?? earlier.rest,
  };
}

// ===== セット =====

/** 使える値にそろえる。重さか回数が範囲の外ならエラー（NaN などを保存しない） */
function checked(s: Omit<DraftSet, 'rpe'> & { rpe: number | null | undefined }): DraftSet {
  const set: DraftSet = { id: s.id, ex: s.ex || NO_NAME, kg: round2(s.kg), reps: s.reps, rpe: rpeValue(s.rpe), note: s.note, at: s.at };
  assertSet(set);
  return set;
}

/** セットを1つ記録して、休憩を始める。最初のセットなら、経過時間もここから。重さか回数が範囲の外ならエラー */
export function logSet(p: { ex: string; kg: number; reps: number; rpe?: number | null; note?: string; restSec: number }, now = Date.now()): DraftSet {
  const set = checked({ id: newId(), ex: p.ex, kg: p.kg, reps: p.reps, rpe: p.rpe, note: p.note ?? '', at: now });
  planForNext = null; // 続きを記録したので、いまのメニューは、このトレーニングのもの
  change(d => ({ ...d, startedAt: d.startedAt ?? now, sets: [...d.sets, set], ex: set.ex, rest: restFrom(now, p.restSec) }));
  return set;
}

export function updateSet(id: string, patch: Partial<Pick<DraftSet, 'kg' | 'reps' | 'rpe' | 'note' | 'ex'>>): void {
  change(d => {
    const old = d.sets.find(s => s.id === id);
    if (!old) return d;
    const set = checked({ ...old, ...patch });
    return { ...d, sets: d.sets.map(s => s === old ? set : s) };
  });
}

/** セットを1つ消す。返した関数を呼ぶと、元の位置に戻る。その id がなければ null */
export function removeSet(id: string): (() => void) | null {
  loadDraft();
  const draft = current.get();
  const index = draft.sets.findIndex(s => s.id === id);
  const set = draft.sets[index];
  if (!set) return null;
  const before = new Set(draft.sets.slice(0, index).map(s => s.id)), after = new Set(draft.sets.slice(index + 1).map(s => s.id));
  change(d => {
    const sets = d.sets.filter(s => s.id !== id);
    return sets.length ? { ...d, sets } : { ...d, sets, startedAt: null, rest: null }; // 1つもなくなれば、経過時間と休憩も戻す
  });
  const where = `${key}#${finished}`;
  return () => {
    if (where !== `${key}#${finished}`) return; // もう保存したか、別の人になった
    change(d => {
      if (d.sets.some(s => s.id === id)) return d;
      // 前にあったセットのあと、後ろにあったセットの前に入れる
      let i = d.sets.reduce((n, s, at) => before.has(s.id) ? at + 1 : n, 0);
      for (let s = d.sets[i]; s && s.at < set.at && !after.has(s.id); s = d.sets[i]) i++;
      const started = [d.startedAt, draft.startedAt].filter(t => t !== null);
      return {
        ...d, sets: [...d.sets.slice(0, i), set, ...d.sets.slice(i)],
        startedAt: started.length ? Math.min(...started) : null,
        rest: d.sets.length ? d.rest : draft.rest,
      };
    });
  };
}

// ===== 種目とメニュー =====

export function selectExercise(ex: string | null): void {
  change(d => d.ex === ex ? d : { ...d, ex });
}

/** 置き忘れた入力があるときに組んだメニュー。その入力を片づけた（保存・捨てる）あと、新しく始める分として残す */
let planForNext: readonly MenuItem[] | null = null;

/** 片づけたあとの、入力中の記録 */
function cleared(): Draft {
  const plan = planForNext;
  planForNext = null;
  return plan?.length ? { ...EMPTY, plan: [...plan], ex: plan[0]?.ex ?? null } : EMPTY;
}

/** メニューを入れて、最初の種目を選ぶ。入力済みのセットは消さない */
export function setPlan(items: readonly MenuItem[], now = Date.now()): void {
  loadDraft();
  planForNext = isStaleDraft(current.get(), now) ? items : null;
  change(d => ({ ...d, plan: [...items], ex: items[0]?.ex ?? d.ex }));
}

/** メニューから外す。いま選んでいる種目なら、次の種目を選ぶ */
export function removePlanItem(ex: string): void {
  change(d => {
    const index = d.plan.findIndex(i => i.ex === ex);
    if (index < 0) return d;
    const plan = d.plan.filter(i => i.ex !== ex);
    return { ...d, plan, ex: d.ex === ex ? (plan[index] ?? plan[plan.length - 1])?.ex ?? null : d.ex };
  });
}

// ===== 休憩 =====

const restFrom = (now: number, sec: number): Rest | null => sec > 0 ? { startedAt: now, endsAt: now + sec * 1000 } : null;
const withRest = (d: Draft, rest: Rest | null): Draft => d.rest === rest ? d : { ...d, rest };

export function startRest(sec: number, now = Date.now()): void {
  change(d => withRest(d, restFrom(now, sec)));
}

/** 休憩を延ばす・縮める（sec は負でもよい）。残りがなくなったら終わり。休憩していないときの＋は、今から始める */
export function addRest(sec: number, now = Date.now()): void {
  change(d => {
    if (!d.rest || d.rest.endsAt <= now) return withRest(d, restFrom(now, sec));
    const endsAt = d.rest.endsAt + sec * 1000;
    return withRest(d, endsAt > now ? { ...d.rest, endsAt } : null);
  });
}

export function skipRest(): void {
  change(d => withRest(d, null));
}

// ===== 終える・捨てる =====

/** 入力中の記録を全部捨てる。返した関数で元に戻せる（そのあとに入力した分も残る） */
export function discardDraft(): () => void {
  loadDraft();
  const draft = current.get(), owner = key;
  const next = cleared();
  change(d => isEmpty(d) ? d : next);
  let undone = false;
  return () => {
    if (undone || key !== owner) return;
    undone = true;
    change(d => isEmpty(draft) ? d : joined(draft, d));
  };
}

const lastAt = (draft: Draft): number => Math.max(...draft.sets.map(s => s.at));

/** 置き忘れた入力か（最後のセットから3時間以上） */
export function isStaleDraft(draft: Draft, now: number): boolean {
  return draft.sets.length > 0 && now - lastAt(draft) >= LONG_PAUSE_MS;
}

/**
 * いま終えたときの、記録の日時と所要時間（秒。分からなければ null）。経過時間の表示にも使える。
 * 最後のセットから3時間以内なら今まで、過ぎていたら最後のセットまで。セットの間が3時間以上空いた所は、所要時間に数えない
 */
export function finishInfo(draft: Draft, now: number): { at: Date; durationSec: number | null } {
  if (!draft.sets.length) return { at: new Date(now), durationSec: null };
  const last = lastAt(draft);
  const open = now - last <= LONG_PAUSE_MS;
  const times = [...(draft.startedAt === null ? [] : [draft.startedAt]), ...draft.sets.map(s => s.at)].sort((a, b) => a - b);
  let ms = open ? Math.max(0, now - last) : 0;
  times.forEach((t, i) => {
    const gap = t - (times[i - 1] ?? t);
    if (gap < LONG_PAUSE_MS) ms += gap;
  });
  return { at: new Date(open ? now : last), durationSec: ms > 0 ? durationValue(ms / 1000) : null };
}

/** トレーニングを終えて保存する。保存できたら true（入力中の記録は空になる）。できなければ、入力中の記録は残る */
export function finishWorkout(now = Date.now()): boolean {
  loadDraft();
  const draft = current.get();
  if (!draft.sets.length) return false;
  const { at, durationSec } = finishInfo(draft, now);
  const sets = draft.sets.map(({ ex, kg, reps, rpe, note }): SetEntry => ({ ex, kg, reps, rpe, note: note.trim() }));
  const outbox = state.outbox;
  try {
    if (!commit(rows => saveWorkoutChanges(rows, sets, at, newId, durationSec))) return false;
  } catch (e) {
    console.warn('保存の途中でエラーになりました:', e);
    if (state.outbox === outbox) return false;
    void flushOutbox(); // 送信待ちには入った（そのあとの、画面の描き直しで失敗した）。残すと、もう一度保存できてしまうので、保存済みとして進む
  }
  finished++;
  const next = cleared();
  change(() => next);
  // 容量がいっぱいで送信待ちを端末に書けていなければ、入力中の記録を消して空いたところに、もう一度書く
  if (loadStored<unknown[]>('outbox')?.length !== state.outbox.length) storeSynced('outbox', state.outbox);
  return true;
}
