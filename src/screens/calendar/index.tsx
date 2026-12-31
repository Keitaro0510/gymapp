// カレンダーの画面。月の表（日ごとの丸に、その日の量だけ水がたまる）と、履歴の一覧を、右上で切り替える
import './calendar.css';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon, Screen, useAppState, useNow, useStore, type IconName } from '../../react/index.ts';
import { createStore } from '../../store.ts';
import { makeBook, monthIndex } from './book.ts';
import { HistoryBody, HistoryTitle } from './history.tsx';
import { MonthBody, MonthPager, MonthTitle } from './month.tsx';

type View = 'calendar' | 'list';
/** 選んだ見方。タブを移っても、閉じるまでは覚えておく */
const viewStore = createStore<View>('calendar');

const VIEWS: readonly { value: View; label: string; icon: IconName }[] = [
  { value: 'calendar', label: 'カレンダー', icon: 'calendar' },
  { value: 'list', label: '一覧', icon: 'list' },
];

export function CalendarScreen() {
  const view = useStore(viewStore), { workouts } = useAppState(), today = useNow();
  const book = useMemo(() => makeBook(workouts), [workouts]);
  const [month, setMonth] = useState(() => monthIndex(today));
  const [pager] = useState(() => new MonthPager(month));
  // 見方を変えたら、一番上から
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { body.current?.closest('.screen')?.scrollTo(0, 0); }, [view]);
  return (
    <Screen
      title={view === 'list' ? <HistoryTitle workouts={workouts} /> : <MonthTitle pager={pager} month={month} workouts={workouts} />}
      right={(
        <div className="seg" role="radiogroup" aria-label="見方">
          <i className="plate" style={{ width: 'calc((100% - 4px) / 2)', transform: `translateX(${view === 'list' ? 100 : 0}%)` }} />
          {VIEWS.map(v => (
            <button key={v.value} type="button" role="radio" aria-checked={v.value === view} aria-label={v.label} className="grid place-items-center" onClick={() => viewStore.set(v.value)}>
              <Icon name={v.icon} size={22} />
            </button>
          ))}
        </div>
      )}
    >
      <div key={view} ref={body} className="cal-body">
        {view === 'list' ? <HistoryBody book={book} /> : <MonthBody pager={pager} month={month} setMonth={setMonth} book={book} onList={() => viewStore.set('list')} />}
      </div>
    </Screen>
  );
}
