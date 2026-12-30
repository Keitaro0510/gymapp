// 時計に合わせて描き直す。残り時間は、数えるのではなく、いつも今の時刻との差で出す
import { useEffect, useReducer } from 'react';

/** next(今) が返す時刻になるたびと、アプリに戻ってきたときに、描き直す。返すのは今の時刻（ミリ秒） */
function useClock(next: (now: number) => number | null, deps: readonly unknown[]): number {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = (): void => {
      const now = Date.now(), at = next(now);
      if (at !== null) timer = setTimeout(tick, Math.max(0, at - now) + 4); // 少し早く呼ばれても、次の数字になっているように
    };
    const tick = (): void => { redraw(); wait(); };
    const onShow = (): void => { if (document.visibilityState === 'visible') { clearTimeout(timer); tick(); } };
    wait();
    document.addEventListener('visibilitychange', onShow);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onShow); };
  }, deps);
  return Date.now();
}

/** 1秒ごと。base からちょうど何秒かの変わり目で描き直す */
export const useSeconds = (base: number): number => useClock(now => now + 1000 - (((now - base) % 1000) + 1000) % 1000, [base]);

/** 決まった時刻（いくつでも）を過ぎたとき */
export const useMoments = (...times: number[]): number => useClock(now => times.filter(t => t > now).sort((a, b) => a - b)[0] ?? null, times);
