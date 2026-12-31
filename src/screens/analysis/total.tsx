// 全期間: はじめからの積み上げ、種目ごとの最高重量とボリューム、ふり返りの入口
import { useMemo, useState, type CSSProperties } from 'react';
import { Figure, LineChart, Meter, type LinePoint } from '../../charts/index.ts';
import { openOverlay } from '../../navigation.ts';
import { formatNumber, GhostButton, Icon, Seg } from '../../react/index.ts';
import { exerciseTotals } from '../../stats.ts';
import type { Workout } from '../../types.ts';
import { cumulative, recapEntries } from './data.ts';
import { amount, amountText, dateText, emOf, endText, mdw } from './format.ts';
import { Scene, TableButton, TableSheet } from './parts.tsx';

export function Total({ workouts, now, onPick }: { workouts: Workout[]; now: Date; onPick(name: string): void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const sums = useMemo(() => cumulative(workouts), [workouts]);
  const points = useMemo(() => sums.map((p): LinePoint => ({ t: p.date.getTime(), v: p.volume })), [sums]);
  const last = sums.length - 1, cur = sums[picked ?? last], first = sums[0], end = sums[last];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const spans = useMemo(() => [{ from: first?.date.getTime() ?? 0, to: first === end ? first?.date.getTime() ?? 0 : Math.max(today, end?.date.getTime() ?? 0) }], [first, end, today]);
  if (!cur || !first || !end) return null;
  const big = amount(cur.volume, end.volume), quick = picked !== null;
  const recaps = recapEntries(workouts, now);
  return (
    <Scene id="total" title="はじめから、これまで" right={<TableButton onClick={() => setTable(true)} />}>
      <div className="an-hero" style={{ '--em': emOf([formatNumber(amount(end.volume).value, big.decimals)]) } as CSSProperties}>
        <Figure className="an-number" value={big.value} unit={big.unit} decimals={big.decimals} quick={quick} />
        <div className="an-side"><span>{quick ? `${dateText(cur.date, now)} まで` : `${dateText(first.date, now)} から`}</span><small>{end.volume ? '上げた重さの合計' : '自重の記録だけ'}</small></div>
      </div>
      <div className="an-bleed">
        <LineChart
          tone="sea" height={176} points={points} spans={spans} span={0} rest={last} selected={picked} onSelect={setPicked} endText={endText(spans[0]?.to ?? today, now)}
          label="ボリュームの積み上げ" textAt={i => { const p = sums[i]; return p ? `${mdw(p.date)}まで ${amountText(p.volume, end.volume)}・${p.sessions}回・${p.sets}セット` : ''; }}
        />
      </div>
      <dl className="an-sums">
        <div><dt>トレーニング</dt><dd><Figure value={cur.sessions} unit="回" quick={quick} /></dd></div>
        <div><dt>セット</dt><dd><Figure value={cur.sets} quick={quick} /></dd></div>
        <div><dt>記録した日</dt><dd><Figure value={(picked ?? last) + 1} unit="日" quick={quick} /></dd></div>
      </dl>
      <TableSheet open={table} onClose={() => setTable(false)} table={() => ({
        title: 'これまでの積み上げ', head: ['日付', 'ボリューム', 'セット', '回'],
        rows: [...sums].reverse().map(p => [dateText(p.date, now), `${formatNumber(p.volume, 0)}kg`, formatNumber(p.sets), formatNumber(p.sessions)]),
      })} />
      <ByExercise workouts={workouts} onPick={onPick} />
      {recaps.length > 0 && (
        <div className="an-recaps">
          {recaps.map(r => <button key={r.period} type="button" onClick={() => openOverlay({ kind: 'recap', period: r.period, start: r.start })}><Icon name="play" size={22} /><span>{r.label}</span><Icon name="next" size={20} /></button>)}
        </div>
      )}
    </Scene>
  );
}

// ---------- 種目ごと ----------

type By = 'best' | 'vol';
const BYS = [{ value: 'best', label: '最高重量' }, { value: 'vol', label: 'ボリューム' }] as const;
const FEW = 5;
/** 1行の高さ（px）。並べ替えると、行がこの高さずつ動く */
const ROW = 62;

function ByExercise({ workouts, onPick }: { workouts: Workout[]; onPick(name: string): void }) {
  const [by, setBy] = useState<By>('best');
  const [all, setAll] = useState(false);
  const totals = useMemo(() => [...exerciseTotals(workouts)].map(([name, t]) => ({ name, ...t })), [workouts]);
  const order = useMemo(() => {
    const sorted = (key: By): string[] => [...totals].sort((a, b) => b[key] - a[key] || a.name.localeCompare(b.name, 'ja')).map(t => t.name);
    return { best: new Map(sorted('best').map((n, i) => [n, i])), vol: new Map(sorted('vol').map((n, i) => [n, i])) };
  }, [totals]);
  const top = Math.max(...totals.map(t => t[by]), 0) || 1, count = all ? totals.length : Math.min(FEW, totals.length);
  return (
    <div className="an-by">
      <Seg wide value={by} options={BYS} label="種目ごとに見るもの" onChange={setBy} />
      <ul style={{ height: count * ROW }}>
        {totals.map(t => {
          const at = order[by].get(t.name) ?? 0, off = at >= count;
          return (
            <li key={t.name} data-off={off || undefined} style={{ height: ROW, transform: `translateY(${at * ROW}px)` }}>
              <button type="button" onClick={() => onPick(t.name)} tabIndex={off ? -1 : undefined} aria-hidden={off || undefined}>
                <b>{t.name}</b>
                <span className="num">{t[by] > 0 ? formatNumber(t[by], by === 'vol' ? 0 : undefined) : '自重'}{t[by] > 0 && <small>kg</small>}</span>
                <Meter part={t[by] / top} level={3} />
              </button>
            </li>
          );
        })}
      </ul>
      {totals.length > FEW && <GhostButton small className="mx-auto mt-4" onClick={() => setAll(!all)}>{all ? '上の5種目だけにする' : `全部の${totals.length}種目を見る`}</GhostButton>}
    </div>
  );
}
