// 休憩: 青い水が満ちて、残りに合わせて下がる。残りは、いつも今の時刻との差で出す
import { useLayoutEffect, useRef } from 'react';
import { Water } from '../../react/index.ts';
import type { Rest } from '../../session.ts';
import { formatClock } from '../../timer-core.ts';
import { countdownText, restLevel } from './log-core.ts';
import { useSeconds } from './use-time.ts';

const FILL_MS = 480;
/** 見えない所まで下げる（波の分も） */
const EMPTY = 'translateY(106%)';
const at = (level: number): string => `translateY(${(1 - level * .97) * 100}%)`;

/** 水。動かすのは transform だけで、毎秒の描き直しはしない（合成の動き）。長さが変わったら、今の高さから動かし直す */
export function RestWater({ rest }: { rest: Rest | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let moving: Animation[] = [];
    const pour = (): void => {
      const now = Date.now(), from = getComputedStyle(el).transform;
      for (const m of moving) m.cancel();
      const left = rest ? rest.endsAt - now : 0;
      if (!rest || left <= 0) { moving = []; return; }
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const fill = still ? 0 : Math.min(FILL_MS, left / 2);
      moving = [
        el.animate([{ transform: from }, { transform: at(restLevel(rest, now + fill)) }], { duration: fill, easing: 'cubic-bezier(.2,.8,.2,1)' }),
        // 動きを減らす設定では、5秒ごとに、段で下げる
        el.animate([{ transform: at(restLevel(rest, now + fill)) }, { transform: at(0) }], { delay: fill, duration: left - fill, fill: 'forwards', easing: still ? `steps(${Math.max(1, Math.ceil(left / 5000))})` : 'linear' }),
      ];
    };
    pour();
    const onShow = (): void => { if (document.visibilityState === 'visible') pour(); }; // 離れている間は、動きが止まっていることがある
    document.addEventListener('visibilitychange', onShow);
    return () => {
      document.removeEventListener('visibilitychange', onShow);
      const from = getComputedStyle(el).transform;
      for (const m of moving) m.cancel();
      if (el.isConnected) el.animate([{ transform: from }, { transform: EMPTY }], { duration: 420, easing: 'cubic-bezier(.4,0,.7,.4)' }); // 次の動きが、この高さから始まる
    };
  }, [rest]);
  return <div className="log-water" data-on={rest ? '' : undefined}><Water ref={ref} level={0} /></div>;
}

/** 残りの大きな数字 */
export function Countdown({ endsAt }: { endsAt: number }) {
  const text = countdownText(endsAt - useSeconds(endsAt));
  return <span className="log-count"><b className="num" role="timer" aria-label={`休憩の残り ${text}`} data-length={text.length}>{text}</b></span>;
}

/** 残り（小さく）。休憩のまま、数字を直しているとき */
export function SmallCountdown({ endsAt }: { endsAt: number }) {
  return <span className="num">{countdownText(endsAt - useSeconds(endsAt))}</span>;
}

/** 休憩が終わってからの時間 */
export function RestOver({ endsAt }: { endsAt: number }) {
  return <p className="log-over" role="status">レスト終わり <span className="num">+{formatClock(useSeconds(endsAt) - endsAt)}</span></p>;
}
