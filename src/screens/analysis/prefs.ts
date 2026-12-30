// 前に選んだ、種目・期間・週か月か。キーは今までの版と同じなので、そのまま引き継ぐ。gym:scrub-seen だけ新しい（なぞれることを、もう知っている印）
import type { BestRange } from './data.ts';
import type { PeriodKind } from '../../stats.ts';

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* 保存できなくても、画面は使える */ }
}

export const prefs = {
  exercise: (): string | null => read('gym:best-ex'),
  setExercise: (v: string): void => write('gym:best-ex', v),
  range: (): BestRange => read('gym:best-range') === '3m' ? '3m' : 'all',
  setRange: (v: BestRange): void => write('gym:best-range', v),
  period: (): PeriodKind => read('gym:stats-period') === 'month' ? 'month' : 'week',
  setPeriod: (v: PeriodKind): void => write('gym:stats-period', v),
  knowsScrub: (): boolean => read('gym:scrub-seen') === '1',
  setKnowsScrub: (): void => write('gym:scrub-seen', '1'),
};
