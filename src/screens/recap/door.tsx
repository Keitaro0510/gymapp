// ふり返りの入口。暗い海から、その期間に光った体が見えている帯。押すと、全画面のふり返りが開く
import { useMemo } from 'react';
import './recap.css';
import { AvatarStill } from '../../avatar/avatar-still.tsx';
import { dayKey } from '../../clock.ts';
import { volumeText } from '../../coach/common.ts';
import { effortLevels } from '../../coach/effort.ts';
import { openOverlay } from '../../navigation.ts';
import { Icon, useAppState, useNow } from '../../react/index.ts';
import { addDays, summarizeRange } from '../../stats.ts';
import { bright, periodEnd, periodName } from './scenes.ts';

export { yearEndRecap } from './scenes.ts';

/** start は、その月・年の最初の日。記録のない期間なら、何も出さない。side は、見せる向き */
export function RecapDoor({ period, start, side = 'front' }: { period: 'month' | 'year'; start: Date; side?: 'front' | 'back' }) {
  const { workouts, partsByName } = useAppState();
  const today = useNow(), key = dayKey(start);
  const { sum, levels } = useMemo(() => {
    const from = new Date(start.getFullYear(), start.getMonth(), start.getDate()), end = periodEnd(period, from), tomorrow = addDays(today, 1);
    const until = end < tomorrow ? end : tomorrow;
    return { sum: summarizeRange(workouts, from, until), levels: bright(effortLevels(workouts, partsByName, from, until)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 日付は、同じ日なら同じものとみなす
  }, [workouts, partsByName, period, key, today]);
  if (!sum.days) return null;
  return (
    <button type="button" className={`recap-door ${period}`} onClick={() => openOverlay({ kind: 'recap', period, start: key })}>
      <span className="recap-door-body" aria-hidden="true"><span><AvatarStill levels={levels} side={side} /></span></span>
      <span className="recap-door-play"><Icon name="play" size={20} /></span>
      <span className="recap-door-text">
        <b>{periodName(period, start)}のふり返り</b>
        <small>{sum.days}日{sum.totalWeight > 0 ? `、${volumeText(sum.totalWeight)}` : ''}</small>
      </span>
    </button>
  );
}
