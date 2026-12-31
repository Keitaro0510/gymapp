// 月の表。横になぞると指についてきて、となりの月へめくれる。日の丸には、その日の量だけ水がたまる
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { dayKey } from '../../clock.ts';
import type { PartsByName } from '../../coach/types.ts';
import { goTab } from '../../navigation.ts';
import { BigNumber, GhostButton, Icon, IconButton, useAppState, useNow } from '../../react/index.ts';
import { computeMonthStats, formatDiff } from '../../stats.ts';
import type { StoredWorkout } from '../../types.ts';
import { RecapDoor, yearEndRecap } from '../recap/door.tsx';
import { dateText, dayFromKey, defaultDay, monthIndex, monthStart, partsText, summaryText, timeText, weekRows, type Book } from './book.ts';
import { DeleteButton, SetList } from './day.tsx';
import { reducedMotion, spring, Swipe, type Motion } from './swipe.ts';

/** めくる動きと、それについて動くもの（題・表・下の段）をつなぐ */
export class MonthPager {
  readonly swipe: Swipe;
  readonly origin: number;
  private parts = new Set<(m: Motion) => void>();
  private slosh: Motion = { x: 0, v: 0 };
  private speed = 0;
  /** 表の幅（めくる1ページ分） */
  width = 390;
  range: readonly [number, number] = [0, 0];
  onPage: (i: number) => void = () => {};
  /** 丸の水を探す所（月の表） */
  water: HTMLElement | null = null;

  constructor(start: number) {
    this.origin = start;
    this.swipe = new Swipe(start, {
      width: () => this.width, range: () => this.range, reduced: reducedMotion,
      onPage: i => this.onPage(i),
      onFrame: (m, dt) => {
        for (const f of this.parts) f(m);
        return this.tilt(m, dt);
      },
    });
  }

  /** 動きに合わせて描く関数を足す。戻り値で外す */
  follow(f: (m: Motion) => void): () => void {
    this.parts.add(f);
    f(this.swipe.motion);
    return () => { this.parts.delete(f); };
  }

  /** 丸の水を、外から押して揺らす */
  shake(push: number): void {
    if (reducedMotion()) return;
    this.slosh = { x: this.slosh.x, v: this.slosh.v + push };
    this.swipe.wake();
  }

  /** めくる速さが変わると、丸の水が遅れて傾き、しばらく揺れる。揺れが残っている間は true */
  private tilt(m: Motion, dt: number): boolean {
    if (reducedMotion()) return false;
    const push = (m.v - this.speed) * 34;
    this.speed = m.v;
    const s = spring({ x: this.slosh.x, v: this.slosh.v + Math.max(-260, Math.min(260, push)) }, 0, dt, 110, 5.5);
    const calm = Math.abs(s.x) < .05 && Math.abs(s.v) < .6;
    this.slosh = calm ? { x: 0, v: 0 } : { x: Math.max(-16, Math.min(16, s.x)), v: s.v };
    // 見えている月の水だけを、1つずつ傾ける（変数で配ると、表の全部の見た目を計算し直すことになって重い）
    const turn = this.slosh.x ? `rotate(${this.slosh.x.toFixed(2)}deg)` : '';
    for (const el of this.water?.querySelectorAll<HTMLElement>('.cal-grid[data-on] i > b') ?? []) el.style.transform = turn;
    return !calm;
  }
}

/** 大きな月の数字。めくるのに合わせて、前後の月と入れ替わる */
export function MonthTitle({ pager, month, workouts }: { pager: MonthPager; month: number; workouts: readonly StoredWorkout[] }) {
  const root = useRef<HTMLSpanElement>(null);
  const counts = useMemo(() => {
    const m = new Map<number, number>();
    for (const w of workouts) { const i = monthIndex(new Date(w.date)); m.set(i, (m.get(i) ?? 0) + 1); }
    return m;
  }, [workouts]);
  useLayoutEffect(() => pager.follow(({ x }) => {
    for (const el of root.current?.children ?? []) {
      const d = Number((el as HTMLElement).dataset.i) - x;
      (el as HTMLElement).style.transform = `translateX(${(d * 150).toFixed(1)}px)`;
      (el as HTMLElement).style.opacity = String(Math.max(0, 1 - Math.abs(d) * 1.9));
    }
  }), [pager, month]);
  return (
    <span ref={root} className="cal-titles">
      {[month - 1, month, month + 1].map(i => {
        const d = monthStart(i), n = counts.get(i);
        return (
          <span key={i} data-i={i} aria-hidden={i !== month}>
            <b className="num">{d.getMonth() + 1}</b>
            <span><b>月</b><small>{d.getFullYear()}年{n ? `、${n}回` : ''}</small></span>
          </span>
        );
      })}
    </span>
  );
}

/** 1か月の表 */
const MonthGrid = memo(function MonthGrid({ month, on, today, selected, book, partsByName, onPick }: {
  month: number; on: boolean; today: string; selected: string | null; book: Book; partsByName: PartsByName; onPick(key: string): void;
}) {
  const first = monthStart(month), lead = (first.getDay() + 6) % 7;
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return (
    <div className="cal-grid" data-on={on || undefined} inert={!on} role="group" aria-label={`${first.getFullYear()}年${first.getMonth() + 1}月`}>
      {Array.from({ length: days }, (_, k) => {
        const date = new Date(first.getFullYear(), first.getMonth(), k + 1), key = dayKey(date);
        const list = book.days.get(key), level = book.dayWater.get(key) ?? 0;
        const said = list ? `、${partsText(list.flatMap(w => w.sets), partsByName) || '記録あり'}${list.length > 1 ? `、${list.length}回` : ''}` : '';
        return (
          <button
            key={key} type="button" className={`cal-day ${list ? 'did' : ''} ${key === today ? 'is-today' : ''} ${key === selected ? 'sel' : ''}`}
            style={{ gridColumnStart: k ? undefined : lead + 1, '--y': `${((1 - (.25 + .6 * level)) * 100).toFixed(1)}%`, '--i': k } as CSSProperties}
            aria-pressed={key === selected} aria-label={`${dateText(date)}${key === today ? '、今日' : ''}${said}`} onClick={() => onPick(key)}
          >
            {list && <i><b /></i>}<u>{k + 1}</u>
          </button>
        );
      })}
    </div>
  );
});

export function MonthBody({ pager, month, setMonth, book, onList }: { pager: MonthPager; month: number; setMonth(i: number): void; book: Book; /** 履歴の一覧に切り替える */ onList(): void }) {
  const { workouts, partsByName, server, loadingRemote } = useAppState();
  const today = useNow(), now = monthIndex(today), todayKey = dayKey(today);
  // 自分で押した日。押していなければ、その月で最後にやった日を見せる
  const [picked, setPicked] = useState<string | null>(null);
  const inMonth = picked !== null && monthIndex(dayFromKey(picked)) === month;
  const selected = inMonth ? picked : defaultDay(book, month, today);

  const area = useRef<HTMLDivElement>(null), strip = useRef<HTMLDivElement>(null), lower = useRef<HTMLDivElement>(null);
  const min = Math.min(book.first ?? now, now), max = Math.max(book.last ?? now, now);
  useLayoutEffect(() => { pager.range = [min, max]; pager.onPage = setMonth; }, [pager, min, max, setMonth]);
  // 記録を消して、いちばん古い月がなくなったとき
  useEffect(() => { if (pager.swipe.page < min || pager.swipe.page > max) pager.swipe.go(pager.swipe.page); }, [pager, min, max]);

  useLayoutEffect(() => {
    const box = area.current;
    if (!box) return;
    let row = 0; // 1週の高さ（px）
    const measure = (): void => { pager.width = box.clientWidth; row = (strip.current?.clientHeight ?? 0) / 6; pager.swipe.wake(); };
    measure();
    const size = new ResizeObserver(measure);
    size.observe(box);
    pager.water = strip.current;
    const off = pager.swipe.attach(box);
    const unfollow = pager.follow(({ x }) => {
      if (strip.current) strip.current.style.transform = `translate3d(${(-(x - pager.origin) * 100).toFixed(3)}%,0,0)`;
      // 週の数（4〜6行）の差の分だけ、下の段を上下させる
      const a = Math.floor(x), t = x - a, rows = weekRows(a) * (1 - t) + weekRows(a + 1) * t;
      if (lower.current) lower.current.style.transform = `translateY(${((rows - 6) * row).toFixed(2)}px)`;
    });
    const hello = setTimeout(() => pager.shake(70), 420); // 開いたとき、注いだ水が少し揺れる
    return () => { off(); unfollow(); size.disconnect(); clearTimeout(hello); pager.water = null; };
  }, [pager]);

  const pick = useMemo(() => (key: string): void => setPicked(key), []);
  const list = selected ? book.days.get(selected) ?? [] : [];
  const yearEnd = month === now ? yearEndRecap(workouts, today) : null;
  const first = monthStart(month), year = first.getFullYear();
  const hasMonth = [...book.days.keys()].some(k => monthIndex(dayFromKey(k)) === month);

  return <>
    <div className="cal-arrows">
      <IconButton name="back" label="前の月" disabled={month <= min} onClick={() => pager.swipe.go(pager.swipe.page - 1)} />
      <IconButton name="next" label="次の月" disabled={month >= max} onClick={() => pager.swipe.go(pager.swipe.page + 1)} />
    </div>
    <div ref={area} className="cal-area">
      <div className="cal-week" aria-hidden="true">{[...'月火水木金土日'].map(c => <span key={c}>{c}</span>)}</div>
      <div ref={strip} className="cal-strip">
        {[month - 1, month, month + 1].filter(i => i >= min && i <= max).map(i => (
          <div key={i} className="cal-page" style={{ transform: `translateX(${(i - pager.origin) * 100}%)` }}>
            <MonthGrid month={i} on={i === month} today={todayKey} selected={i === month ? selected : null} book={book} partsByName={partsByName} onPick={pick} />
          </div>
        ))}
      </div>
    </div>

    <div ref={lower} className="cal-lower">
      {yearEnd && <RecapDoor period="year" start={yearEnd} />}
      {workouts.length === 0
        ? <FirstTime loading={!server && loadingRemote} />
        : <>
          <DayPanel key={selected ?? month} date={selected ? dayFromKey(selected) : null} list={list} partsByName={partsByName} todayKey={todayKey} month={first} />
          {hasMonth && <MonthTotals workouts={workouts} month={month} />}
          {hasMonth && <RecapDoor period="month" start={first} />}
          {!yearEnd && <RecapDoor period="year" start={new Date(year, 0, 1)} side="back" />}
          <button type="button" className="cal-all" onClick={onList}><span>これまでの記録 {workouts.length}回</span><Icon name="next" size={20} /></button>
        </>}
    </div>
  </>;
}

/** 記録が1件もないとき */
function FirstTime({ loading }: { loading: boolean }) {
  return (
    <div className="cal-day-panel">
      <h2 className="text-19 font-semibold">{loading ? '記録を読み込んでいます' : 'まだ記録がありません'}</h2>
      {!loading && <>
        <p className="mt-1 text-14 text-mist">トレーニングを記録すると、その日の丸に、やった量だけ水がたまります。</p>
        <GhostButton small className="mt-4" icon="log" onClick={() => goTab('log')}>最初の1回を記録する</GhostButton>
      </>}
    </div>
  );
}

/** 選んだ日の中身 */
function DayPanel({ date, list, partsByName, todayKey, month }: {
  date: Date | null; list: readonly StoredWorkout[]; partsByName: PartsByName; todayKey: string; month: Date;
}) {
  if (!date) return <div className="cal-day-panel"><p className="text-14 text-mist">{month.getMonth() + 1}月の記録はありません</p></div>;
  const key = dayKey(date), parts = partsText(list.flatMap(w => w.sets), partsByName);
  return (
    <section className="cal-day-panel" aria-live="polite">
      <h2 className="text-19 font-semibold">{dateText(date)}{parts && <span className="ml-2">{parts}</span>}</h2>
      <p className="text-14 text-mist">
        {list.length ? `${list.length > 1 ? `${list.length}回、` : ''}${summaryText(list)}` : key === todayKey ? '今日はまだ記録がありません' : key > todayKey ? 'これからの日です' : '休んだ日'}
      </p>
      {!list.length && key === todayKey && <GhostButton small className="mt-3" icon="log" onClick={() => goTab('log')}>記録する</GhostButton>}
      {list.map((w, i) => (
        <div key={w.id} className={list.length > 1 ? 'mt-3 border-t border-line pt-3' : 'mt-1'}>
          {list.length > 1 && <h3 className="text-15 text-ice">{i + 1}回目　{timeText(new Date(w.date))}<span className="ml-2 text-13 text-mist">{summaryText([w])}</span></h3>}
          <SetList workout={w} />
          <DeleteButton workout={w} label={list.length > 1 ? `${i + 1}回目の記録を消す` : 'この記録を消す'} />
        </div>
      ))}
    </section>
  );
}

/** 月の合計と、前の月との差 */
function MonthTotals({ workouts, month }: { workouts: StoredWorkout[]; month: number }) {
  const { cur, prev, label } = useMemo(() => {
    const a = monthStart(month), b = monthStart(month - 1);
    return {
      cur: computeMonthStats(workouts, a.getFullYear(), a.getMonth()), prev: computeMonthStats(workouts, b.getFullYear(), b.getMonth()),
      label: `${a.getMonth() + 1}月の合計`,
    };
  }, [workouts, month]);
  const small: readonly (readonly [number, string])[] = [[cur.totalSets, 'セット'], [cur.totalReps, '回'], [cur.exCount, '種目'], [cur.prCount, '種目で更新']];
  return (
    <section className="mt-8 border-t border-line pt-6">
      <h2 className="text-17 font-semibold">{label}</h2>
      <div className="mt-3 grid grid-cols-2 gap-x-3">
        <div>
          <BigNumber value={cur.days} unit="日" className="text-[64px]" />
          <p className="mt-1.5 text-13 text-mist">{prev.days ? `前の月より ${formatDiff('count', cur.days, prev.days)}日` : '前の月は記録なし'}</p>
        </div>
        <div>
          <BigNumber value={Math.round(cur.totalWeight / 100) / 10} decimals={1} unit="t" className="text-[64px]" />
          <p className="mt-1.5 text-13 text-mist">{prev.totalWeight ? `前の月より ${formatDiff('volume', cur.totalWeight, prev.totalWeight)}` : '重さ×回数の合計'}</p>
        </div>
      </div>
      <dl className="mt-6 flex justify-between gap-3">
        {small.map(([n, unit]) => (
          <div key={unit} className="flex flex-col-reverse">
            <dt className="mt-1 text-13 text-mist">{unit}</dt>
            <dd className="num text-[28px] font-light">{n.toLocaleString('ja-JP')}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
