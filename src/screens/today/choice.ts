// 今日の画面で選んだもの（体の範囲・向き）。画面は離れると片付くので、ここに持つ。日が変わったら、選ぶ前にもどる
import type { Side } from '../../avatar/avatar.ts';
import { dayKey } from '../../clock.ts';
import { createStore, type Store } from '../../store.ts';
import type { BodyRange } from './view.ts';

export interface Choice { day: string; /** 選んでいなければ null（記録に合わせて決める） */ range: BodyRange | null; side: Side | null }

export const choiceStore: Store<Choice> = createStore<Choice>({ day: '', range: null, side: null });

const RANGE_KEY = 'gym:body-range'; // 前の版と同じキー・同じ値（day か week）

/** 前に選んだ範囲。「回復」は覚えない（前の版にない値なので） */
export function savedRange(): 'day' | 'week' | null {
  try {
    const v = localStorage.getItem(RANGE_KEY);
    return v === 'day' || v === 'week' ? v : null;
  } catch { return null; }
}

function choose(patch: Partial<Choice>): void {
  const day = dayKey(new Date());
  choiceStore.set(c => ({ ...(c.day === day ? c : { range: null, side: null }), ...patch, day }));
}

export function chooseRange(range: BodyRange): void {
  choose({ range });
  if (range === 'recovery') return;
  try { localStorage.setItem(RANGE_KEY, range); } catch { /* 覚えられなくても、今の表示は変わる */ }
}

export const chooseSide = (side: Side): void => choose({ side });
