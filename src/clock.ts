// 「今日」の見張り。iPhone のホーム画面のアプリは閉じずに裏に残るので、開いたときの日付のままにすると、翌朝に開いても「今日」が昨日のままになる。
// 日が変わったか確かめるのは、アプリに戻ってきたときと、0時。日付は、その端末の時刻で決める。React では useNow（src/react/use-now.ts）で読む
import { createStore, type Store } from './store.ts';

/** その端末の時刻での日付 'YYYY-MM-DD' */
export function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 次の日の0時になるまでのミリ秒 */
export function msUntilNextDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime() - date.getTime();
}

/** 今日（その日に最初に確かめた時刻）。同じ日のうちは、同じ値のまま変わらない */
export const dayStore: Store<Date> = createStore(new Date());

/** 日が変わっていたら、dayStore を新しい日にする。変わったら true */
export function checkDay(now: Date): boolean {
  if (dayKey(now) === dayKey(dayStore.get())) return false;
  dayStore.set(now);
  return true;
}

export interface DayWatchDeps {
  win: Pick<Window, 'addEventListener' | 'setTimeout'>;
  doc: Pick<Document, 'addEventListener' | 'visibilityState'>;
  now(): Date;
}

/** 日が変わるのを見張る（src/bootstrap.ts が1回呼ぶ） */
export function watchDay({ win, doc, now }: DayWatchDeps): void {
  const check = (): void => { checkDay(now()); };
  const atMidnight = (): void => {
    win.setTimeout(() => { check(); atMidnight(); }, msUntilNextDay(now()) + 1000);
  };
  check();
  atMidnight();
  doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'visible') check(); });
  win.addEventListener('pageshow', check);
}
