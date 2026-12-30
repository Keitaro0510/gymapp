// 今の時刻・今日
import { useEffect, useState } from 'react';
import { dayStore } from '../clock.ts';
import { useStore } from './store.ts';

/**
 * 今日。日をまたいだら新しい日になる（同じ日のうちは、同じ値のまま。描き直しも起きない）。
 * 「あと何時間」のように時刻が要るときは、everyMs（ミリ秒）を渡す。その間隔と、アプリに戻ってきたときに新しくなる
 */
export function useNow(everyMs?: number): Date {
  const today = useStore(dayStore);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!everyMs) return;
    const tick = (): void => { if (document.visibilityState === 'visible') setNow(new Date()); };
    tick();
    const id = setInterval(tick, everyMs);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [everyMs]);
  return everyMs ? now : today;
}
