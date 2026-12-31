// 履歴の一覧（新しい順に全部）。月ごとに区切り、見えている月の前後だけを描く（何百件でも重くならない）。
// 1行の高さをそろえて、描いていない月も場所だけは取っておく（スクロールの位置がずれない）
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { volumeText } from '../../coach/common.ts';
import type { PartsByName } from '../../coach/types.ts';
import { goTab } from '../../navigation.ts';
import { Empty, Sheet, useAppState, useNow } from '../../react/index.ts';
import { dayKey } from '../../clock.ts';
import { groupByExercise, volume } from '../../stats.ts';
import type { StoredWorkout } from '../../types.ts';
import { dateText, groupByMonth, monthStart, partsText, summaryText, timeText, weekdayText, type Book, type MonthGroup } from './book.ts';
import { DeleteButton, SetList } from './day.tsx';

/** 1行の高さ（px）。calendar.css の .hist-row と同じ */
const ROW = 78;
/** 画面の外も、これだけ先まで描いておく（勢いよく動かしても、空白が見えないように） */
const AHEAD = '1600px 0px';

/** 記録の数と、始めた日 */
export function HistoryTitle({ workouts }: { workouts: readonly StoredWorkout[] }) {
  const oldest = useMemo(() => workouts.reduce<string | null>((a, w) => (a === null || w.date < a ? w.date : a), null), [workouts]);
  const d = oldest ? new Date(oldest) : null;
  return (
    <span className="cal-titles">
      <span>
        <b className="num">{workouts.length}</b>
        <span><b>回</b><small>{d ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日から` : ''}</small></span>
      </span>
    </span>
  );
}

const HistoryRow = memo(function HistoryRow({ workout: w, level, twice, partsByName, onOpen }: {
  workout: StoredWorkout; level: number; twice: boolean; partsByName: PartsByName; onOpen(id: string): void;
}) {
  const at = new Date(w.date), names = [...groupByExercise(w.sets).keys()], parts = partsText(w.sets, partsByName), total = volume(w);
  return (
    <button type="button" className="hist-row" onClick={() => onOpen(w.id)}>
      <span className="cal-day did" style={{ '--y': `${((1 - (.25 + .6 * level)) * 100).toFixed(1)}%` } as CSSProperties}><i><b /></i><u>{at.getDate()}</u></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-16 font-semibold">{parts || names[0] || 'セットなし'}</span>
        <span className="block truncate text-13 text-mist">{weekdayText(at)}{twice ? ` ${timeText(at)}` : ''}　{names.join('、')}</span>
      </span>
      <span className="flex-none text-right">
        <span className="num block text-19 font-light">{total > 0 ? volumeText(total) : '自重'}</span>
        <span className="block text-13 text-mist">{w.sets.length}セット</span>
      </span>
    </button>
  );
});

const MonthBlock = memo(function MonthBlock({ group, early, book, partsByName, onOpen }: {
  group: MonthGroup; early: boolean; book: Book; partsByName: PartsByName; onOpen(id: string): void;
}) {
  const ref = useRef<HTMLElement>(null);
  const [near, setNear] = useState(early);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(list => setNear(list.at(-1)?.isIntersecting ?? false), { root: el.closest('.screen'), rootMargin: AHEAD });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const d = monthStart(group.month);
  return (
    <section ref={ref} className="hist-month" aria-label={`${d.getFullYear()}年${d.getMonth() + 1}月`} style={{ minHeight: group.list.length * ROW }}>
      <h2 className="hist-label">
        <span><b className="num">{d.getMonth() + 1}</b>月</span>
        <small>{d.getFullYear()}年</small>
        <small>{group.list.length}回</small>
        {group.volume > 0 && <small>{volumeText(group.volume)}</small>}
      </h2>
      <div className="min-w-0 flex-1">
        {near && group.list.map(w => (
          <HistoryRow key={w.id} workout={w} level={book.water.get(w.id) ?? 0} twice={(book.days.get(dayKey(new Date(w.date)))?.length ?? 1) > 1} partsByName={partsByName} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
});

export function HistoryBody({ book }: { book: Book }) {
  const { workouts, partsByName, server, loadingRemote } = useAppState();
  useNow(); // 日をまたいだら描き直す
  const groups = useMemo(() => groupByMonth(workouts), [workouts]);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = workouts.find(w => w.id === openId) ?? null;
  if (!workouts.length) {
    return !server && loadingRemote
      ? <Empty title="記録を読み込んでいます" body="少し待つと、ここに出ます" />
      : <Empty title="まだ記録がありません" body="トレーニングを保存すると、ここに新しい順に並びます。" action={{ label: '最初の1回を記録する', onClick: () => goTab('log') }} />;
  }
  const at = open && new Date(open.date), parts = open && partsText(open.sets, partsByName);
  return (
    <div className="mt-4">
      {groups.map((g, i) => <MonthBlock key={g.month} group={g} early={i < 2} book={book} partsByName={partsByName} onOpen={setOpenId} />)}
      <Sheet open={open !== null} onClose={() => setOpenId(null)} title={at ? `${dateText(at)}${parts ? ` ${parts}` : ''}` : ''}>
        {open && at && (
          <div className="pb-2">
            <p className="text-14 text-ice">{timeText(at)}、{summaryText([open])}</p>
            <div className="mt-2 border-t border-line pt-1"><SetList workout={open} /></div>
            <div className="mt-2 border-t border-line pt-1"><DeleteButton workout={open} label="この記録を消す" onDeleted={() => setOpenId(null)} /></div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
