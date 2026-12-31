// 1画面目の下に続くもの: 年のふり返りの入口・週の目標・週の講評
import { useEffect, useMemo, useState } from 'react';
import type { PlateauResult } from '../../coach/types.ts';
import { localReview, weekFacts } from '../../coach/week-review.ts';
import { dayKey } from '../../clock.ts';
import { openOverlay } from '../../navigation.ts';
import { BigNumber, Icon, useAppState, useNow, Water } from '../../react/index.ts';
import { loadReview, savedReview, type Review } from '../../reviews.ts';
import { addDays, periodStart } from '../../stats.ts';
import { getSupa } from '../../supa.ts';
import { plateausAt } from './plateaus.ts';
import { goalLine, reviewWeek, trimNextWeek, weekDots, yearToRecap } from './view.ts';

/** 年末年始だけの、その年のふり返りの入口 */
export function YearEntry() {
  const { workouts } = useAppState(), today = useNow();
  const year = useMemo(() => yearToRecap(workouts, today), [workouts, today]);
  if (!year) return null;
  return (
    <button type="button" className="today-year" onClick={() => openOverlay({ kind: 'recap', period: 'year', start: year.start })}>
      <span className="flex min-w-0 flex-1 items-baseline gap-1"><span className="num">{year.year}</span><span className="text-16 font-semibold">年のふり返り</span></span>
      <Icon name="play" size={22} />
    </button>
  );
}

/** 週の目標: 7つの丸に、やった日の量だけ水が入る */
export function WeekGoal({ goal }: { goal: number }) {
  const { workouts } = useAppState(), today = useNow();
  const dots = useMemo(() => weekDots(workouts, today), [workouts, today]);
  const days = dots.filter(d => d.done).length, left = dots.filter(d => !d.done && (d.today || d.future)).length;
  return (
    <section aria-label="今週の目標">
      <div className="flex items-end gap-4">
        <p className="flex items-baseline"><BigNumber value={days} className="text-[84px]" /><span className="ml-1 text-17">日</span></p>
        <p className="pb-2 leading-snug"><span className="block text-15 text-ice">今週</span><span className="text-15">{goalLine({ days, goal, left })}</span></p>
      </div>
      <ol className="week">
        {dots.map(d => (
          <li key={d.key} className={d.today ? 'today-dot' : ''} aria-label={`${d.label}曜${d.done ? ' 記録あり' : ''}`}>
            <span className={d.done ? 'done' : ''}>{d.done && <Water level={d.level} />}</span>{d.label}
          </li>
        ))}
      </ol>
    </section>
  );
}

const CHECK_EVERY_MS = 30 * 60_000;
let checked = { user: '', at: 0 };

/** Claude の講評。まず覚えてある分を出し、開いて少したってから、新しいものがないか見に行く */
function useReview(): Review | null {
  const userId = useAppState().currentUser?.id ?? '', today = useNow();
  const [review, setReview] = useState(() => (userId ? savedReview(userId) : null));
  useEffect(() => {
    if (!userId) return;
    let gone = false;
    const check = (): void => {
      if (document.visibilityState !== 'visible' || (checked.user === userId && Date.now() - checked.at < CHECK_EVERY_MS)) return;
      checked = { user: userId, at: Date.now() };
      void loadReview(getSupa(), userId).then(r => { if (!gone) setReview(r); });
    };
    setReview(savedReview(userId));
    const t = setTimeout(check, 1500); // 記録の読み込みと、体の用意を先に
    document.addEventListener('visibilitychange', check);
    return () => { gone = true; clearTimeout(t); document.removeEventListener('visibilitychange', check); };
  }, [userId, today]);
  return review;
}

/** これより長い講評は、たたんで出す（字） */
const LONG = 340;

function ReviewText({ text }: { text: string }) {
  const [open, setOpen] = useState(false), long = text.length > LONG;
  return <>
    <p className={`review ${long && !open ? 'line-clamp-9' : ''}`}>{text}</p>
    {long && !open && <button type="button" className="link text-15" onClick={() => setOpen(true)}>続きを読む</button>}
  </>;
}

const shortDate = (d: Date): string => `${d.getMonth() + 1}/${d.getDate()}`;

/** 週の講評。Claude の文が届いていればそれ、なければ端末の計算の文 */
export function WeekReview({ goal, plateaus, now }: { goal: number; plateaus: readonly PlateauResult[]; now: Date }) {
  const { workouts, partsByName } = useAppState();
  const review = useReview();
  const { start, reading } = reviewWeek(now), startKey = dayKey(start);
  const own = useMemo(() => {
    if (!workouts.some(w => new Date(w.date) < addDays(start, 7))) return ''; // 最初の週は、まだ講評するものがない
    const text = localReview(weekFacts({ workouts, partsByName, weekStart: start, plateaus: reading === 'now' ? plateaus : plateausAt(workouts, addDays(start, 6), partsByName) }), goal, reading);
    const begun = reading === 'later' && workouts.some(w => new Date(w.date) >= addDays(start, 7));
    return begun ? trimNextWeek(text) : text;
  }, [workouts, partsByName, plateaus, goal, startKey, reading]);

  const claude = review && review.weekStart >= startKey ? review : null, text = claude?.body ?? own;
  if (!text) return null;
  const from = claude ? new Date(`${claude.weekStart}T00:00:00`) : start, isLast = dayKey(from) < dayKey(periodStart('week', now));
  return (
    <section className="mt-12" aria-label="週のふり返り">
      <h2 className="text-17 font-semibold">{isLast ? '先週' : '今週'}のふり返り<span className="ml-2 text-13 font-normal text-mist">{shortDate(from)}〜{shortDate(addDays(from, 6))}</span></h2>
      <ReviewText key={text} text={text} />
      <p className="mt-3 text-13 text-mist">{claude ? 'Claude が書きました' : '記録の数から、この端末で書きました'}</p>
    </section>
  );
}
