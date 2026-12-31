// これから記録する重さと回数。±で動かした途中の数字は、タブを離れても、iPhone がアプリを閉じても残す
// （動かしたことを忘れて、前の重さのまま記録しないように）。記録そのものは src/session.ts が持つ
import { useMemo } from 'react';
import { useStore } from '../../react/index.ts';
import type { Draft } from '../../session.ts';
import { createStore } from '../../store.ts';
import { userKey } from '../../sync.ts';
import type { Workout } from '../../types.ts';
import { countOf, firstEntry, type Entry } from './log-core.ts';

export const KG_MAX = 9999.99, REPS_MAX = 32767;
/** これより前に動かした数字は使わない（前のトレーニングのもの） */
const KEEP_MS = 3 * 3600e3;

/** 動かした数字。ex と n（その種目の、記録したセット数）と from（動かす前の数字）が同じ間だけ使う */
interface Typed extends Entry { ex: string; n: number; from: Entry; at: number }

const typedStore = createStore<Typed | null>(null);
let loadedKey = '';

const isEntry = (v: Partial<Entry> | null | undefined): v is Entry =>
  Number.isFinite(v?.kg) && (v?.kg ?? -1) >= 0 && (v?.kg ?? 0) <= KG_MAX && Number.isInteger(v?.reps) && (v?.reps ?? 0) >= 1 && (v?.reps ?? 0) <= REPS_MAX;

function load(): void {
  try {
    const key = userKey('log-input');
    if (key === loadedKey) return;
    loadedKey = key;
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as Typed | null;
    typedStore.set(isEntry(v) && isEntry(v.from) ? v : null);
  } catch { typedStore.set(null); }
}

function save(typed: Typed): void {
  typedStore.set(typed);
  try { localStorage.setItem(userKey('log-input'), JSON.stringify(typed)); } catch { /* 覚えられなくても、画面では変わる */ }
}

/** いま出す数字と、動かす関数。動かした数字がなければ、firstEntry（前のセット・メニュー・前回）の値 */
export function useEntry(draft: Draft, ex: string, workouts: readonly Workout[]): [Entry, (patch: Partial<Entry>) => void] {
  load();
  const typed = useStore(typedStore);
  const { sets, plan } = draft;
  const from = useMemo(() => firstEntry({ ex, sets, plan, workouts }), [ex, sets, plan, workouts]);
  const n = countOf(sets, ex);
  const valid = typed && typed.ex === ex && typed.n === n && typed.from.kg === from.kg && typed.from.reps === from.reps && Date.now() - typed.at < KEEP_MS;
  const entry = valid ? { kg: typed.kg, reps: typed.reps } : from;
  return [entry, patch => {
    const next = { ...entry, ...patch };
    if (isEntry(next)) save({ ...next, ex, n, from, at: Date.now() });
  }];
}
