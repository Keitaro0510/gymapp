// 量: 週・月ごとのボリュームと、前の期間の同じ日までとの比較
import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { BarChart, Figure, useSeen, type BarItem } from '../../charts/index.ts';
import { formatNumber, Seg } from '../../react/index.ts';
import { addDays, comparePeriods, periodSeries, shiftPeriod, type PeriodKind, type PeriodPoint } from '../../stats.ts';
import type { Workout } from '../../types.ts';
import { compareRows, type CompareRow } from './data.ts';
import { amount, amountText, dateText, emOf, md } from './format.ts';
import { Scene, TableButton, TableSheet } from './parts.tsx';
import { prefs } from './prefs.ts';

const KINDS = [{ value: 'week', label: '週' }, { value: 'month', label: '月' }] as const;
export const COUNT = 12;

/** 「12/21〜12/27」「11月」。途中の期間は「12/28〜今日」 */
export function periodText(kind: PeriodKind, p: Pick<PeriodPoint, 'start' | 'current'>, now: Date): string {
  if (kind === 'month') return `${p.start.getFullYear() === now.getFullYear() ? '' : `${p.start.getFullYear()}年`}${p.start.getMonth() + 1}月`;
  if (p.current) return p.start.toDateString() === now.toDateString() ? '今日から' : `${md(p.start)}〜今日`;
  return `${dateText(p.start, now)}〜${md(addDays(shiftPeriod('week', p.start, 1), -1))}`;
}
/** 棒の下の字。混み合わないように、とびとびに出す */
export const axisText = (kind: PeriodKind, start: Date, i: number): string =>
  i === COUNT - 1 ? (kind === 'week' ? '今週' : '今月') : (COUNT - 1 - i) % 3 ? '' : kind === 'week' ? md(start) : `${start.getMonth() + 1}月`;

export function Volume({ workouts, now }: { workouts: Workout[]; now: Date }) {
  const [kind, setKind] = useState<PeriodKind>(prefs.period);
  const [picked, setPicked] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const series = useMemo(() => periodSeries(workouts, kind, now, COUNT), [workouts, kind, now]);
  const compare = useMemo(() => comparePeriods(workouts, kind, now), [workouts, kind, now]);
  const top = Math.max(...series.map(p => p.volume)), at = picked ?? COUNT - 1, cur = series[at];
  const items = series.map((p, i): BarItem => ({ value: p.volume, label: axisText(kind, p.start, i), now: p.current }));
  if (!cur) return null;
  const shown = amount(cur.volume, top);
  const word = kind === 'week' ? '週' : '月';
  return (
    <Scene id="volume" title={`今${word}の量`} right={<Seg value={kind} options={KINDS} label="週か月か" onChange={v => { setPicked(null); setKind(v); prefs.setPeriod(v); }} />}>
      <div className="an-hero" style={{ '--em': emOf(series.map(p => { const a = amount(p.volume, top); return formatNumber(a.value, a.decimals); })) } as CSSProperties}>
        <Figure className="an-number" value={shown.value} unit={shown.unit} decimals={shown.decimals} quick={picked !== null} />
        <div className="an-side">
          <span>{periodText(kind, cur, now)}</span>
          <small>{!cur.days ? (picked === null ? 'まだ記録なし' : '記録なし') : !cur.volume ? '自重の記録だけ' : picked === null ? '重さ×回数の合計' : `${cur.days}日トレーニング`}</small>
        </div>
      </div>
      <BarChart
        items={items} selected={picked} onSelect={setPicked} format={v => amountText(v, top)}
        label={`${word}ごとのボリューム`} textAt={i => { const p = series[i]; return p ? `${periodText(kind, p, now)} ${amountText(p.volume, top)}・${p.days}日` : ''; }}
      />
      <Compare rows={compareRows(compare)} kind={kind} prevText={`先${word}の同じ日まで`} />
      <div className="an-tools an-note">
        <p>{`${md(compare.curStart)}〜${md(now)} と ${md(compare.prevStart)}〜${md(new Date(Math.min(addDays(compare.prevStart, compare.elapsed).getTime(), compare.curStart.getTime()) - 1))}`}</p>
        <TableButton onClick={() => setTable(true)} />
      </div>
      <TableSheet open={table} onClose={() => setTable(false)} table={() => ({
        title: `${word}ごとの量`, head: ['期間', 'ボリューム', '日数'],
        rows: [...series].reverse().map(p => [periodText(kind, p, now), `${formatNumber(p.volume, 0)}kg`, `${p.days}日`]),
      })} />
    </Scene>
  );
}

// ---------- 比較 ----------

const NAMES: Record<CompareRow['id'], { name: string; unit: string }> = {
  days: { name: 'やった日', unit: '日' }, volume: { name: 'ボリューム', unit: '' }, sets: { name: 'セット', unit: '' }, records: { name: '最高重量を\n更新した種目', unit: '' },
};
/** 前の期間と同じ所に引く線の高さ。上に余白を残し、超えた分が見えるように */
const LINE = .62;

/** 4本の水。点線が前の期間の同じ日までの量で、今の量が水の高さ。線を超えたかが、ひと目で分かる */
function Compare({ rows, kind, prevText }: { rows: CompareRow[]; kind: PeriodKind; prevText: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  return (
    <div ref={ref} className="an-tubes" style={{ '--line': LINE } as CSSProperties}>
      <p className="an-line"><span>{prevText}</span></p>
      <dl>
        {rows.map((r, i) => {
          const text = (v: number): string => r.id === 'volume' ? amountText(v, Math.max(r.cur, r.prev)) : `${formatNumber(v)}${NAMES[r.id].unit}`;
          return (
            <div key={`${r.id}${kind}`}>
              <dt>{NAMES[r.id].name}</dt>
              <dd>
                <span className="an-tube" aria-hidden="true"><i style={{ transform: `translateY(${(1 - (seen ? Math.min(1, r.part * LINE) : 0)) * 100}%)`, transitionDelay: `${i * 70}ms` }} /></span>
                <b className="num">{text(r.cur)}</b>
                <em>{r.diff || '前は 0'}</em>
                <small>前 {text(r.prev)}</small>
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
