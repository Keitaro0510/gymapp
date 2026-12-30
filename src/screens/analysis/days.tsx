// 頻度: 週ごとの日数と目標、1年の濃淡
import { useMemo, useState, type CSSProperties } from 'react';
import { Figure, Heatmap, PillChart, type BarItem } from '../../charts/index.ts';
import { formatNumber, IconButton, useStore } from '../../react/index.ts';
import { settingsStore, updateSettings } from '../../settings.ts';
import { periodSeries } from '../../stats.ts';
import type { Workout } from '../../types.ts';
import { HEAT_LEVELS, HEAT_WEEKS, heatDays, type HeatDay } from './data.ts';
import { amount, amountText, dateText, emOf, mdw } from './format.ts';
import { Scene, TableButton, TableSheet } from './parts.tsx';
import { axisText, COUNT, periodText } from './volume.tsx';

const MAX_GOAL = 7;

export function Days({ workouts, now }: { workouts: Workout[]; now: Date }) {
  const { weeklyGoal: goal } = useStore(settingsStore);
  const [picked, setPicked] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const weeks = useMemo(() => periodSeries(workouts, 'week', now, COUNT), [workouts, now]);
  const cur = weeks[picked ?? COUNT - 1];
  if (!cur) return null;
  const reached = weeks.filter(w => !w.current && w.days >= goal).length;
  const items = weeks.map((w, i): BarItem => ({ value: w.days, label: axisText('week', w.start, i), now: w.current }));
  const left = goal - cur.days;
  return (
    <Scene id="days" title="今週やった日" right={(
      <div className="an-goal" role="group" aria-label="週の目標">
        <IconButton name="minus" label="目標を1日減らす" size={20} disabled={goal <= 1} onClick={() => updateSettings({ weeklyGoal: goal - 1 })} />
        <span aria-live="polite">週{goal}日</span>
        <IconButton name="plus" label="目標を1日増やす" size={20} disabled={goal >= MAX_GOAL} onClick={() => updateSettings({ weeklyGoal: goal + 1 })} />
      </div>
    )}>
      <div className="an-hero" style={{ '--em': emOf(['0']) } as CSSProperties}>
        <Figure className="an-number" value={cur.days} unit="日" quick={picked !== null} />
        <div className="an-side">
          <span>{picked === null ? (left > 0 ? `目標まで あと${left}日` : '目標に届きました') : periodText('week', cur, now)}</span>
          <small>{picked === null ? `目標は 週${goal}日` : left > 0 ? `${goal}日のうち` : '目標に届いた週'}</small>
        </div>
      </div>
      <PillChart
        items={items} goal={goal} rows={Math.max(5, goal, ...weeks.map(w => w.days))} selected={picked} onSelect={setPicked} label="週ごとのトレーニングした日数"
        textAt={i => { const w = weeks[i]; return w ? `${periodText('week', w, now)} ${w.days}日${w.days >= goal ? ' 目標に届いた週' : ''}` : ''; }}
      />
      <div className="an-tools">
        <p className="an-text">終わった{COUNT - 1}週のうち <b>{reached}週</b>が、週{goal}日以上</p>
        <TableButton onClick={() => setTable(true)} />
      </div>
      <TableSheet open={table} onClose={() => setTable(false)} table={() => ({
        title: '週ごとの日数', head: ['週', 'やった日', `目標（週${goal}日）`],
        rows: [...weeks].reverse().map(w => [periodText('week', w, now), `${w.days}日`, w.days >= goal ? '届いた' : w.current ? '途中' : '']),
      })} />
      <Year workouts={workouts} now={now} />
    </Scene>
  );
}

// ---------- 1年 ----------

/** その日の文。「11/3（火） 3.2t・18セット」「11/3（火） 自重・12セット」「記録なし」 */
const dayText = (d: HeatDay): string => d.trained ? `${d.volume > 0 ? amountText(d.volume) : '自重'}・${d.sets}セット` : '記録なし';

function Year({ workouts, now }: { workouts: Workout[]; now: Date }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  // はじめて半年たっていなければ、記録のない前半の段は出さない
  const [cells, bands] = useMemo(() => {
    const all = heatDays(workouts, now), half = all.length / 2;
    return all.findIndex(c => c.trained) >= half ? [all.slice(half).map(c => ({ ...c, col: c.col - HEAT_WEEKS / 2 })), 1] : [all, 2];
  }, [workouts, now]);
  const months = useMemo(() => cells.filter(c => c.date.getDate() === 1).map(c => ({ col: c.col, text: `${c.date.getMonth() + 1}月` })), [cells]);
  const trained = useMemo(() => cells.filter(c => c.trained), [cells]);
  const day = picked === null ? null : cells[picked] ?? null;
  // なぞった日の大きな数字。重さを使った日はボリューム、自重だけの日はセット数
  const big = !day ? { value: trained.length, unit: '日', decimals: 0 }
    : day.volume > 0 ? amount(day.volume) : { value: day.sets, unit: 'セット', decimals: 0 };
  return (
    <div className="an-year">
      <div className="an-hero">
        <Figure className="an-number" value={big.value} unit={big.unit} decimals={big.decimals} quick={!!day} />
        <div className="an-side">
          <span>{day ? `${dateText(day.date, now) === mdw(day.date).slice(0, -3) ? '' : `${day.date.getFullYear()}年 `}${mdw(day.date)}` : 'この1年で、記録した日'}</span>
          {day && <small>{!day.trained ? '記録なし' : day.volume > 0 ? `${formatNumber(day.sets)}セット` : '自重だけの日'}</small>}
        </div>
      </div>
      <Heatmap cells={cells} levels={HEAT_LEVELS} bands={bands} months={months} selected={picked} onSelect={setPicked} label="この1年の、日ごとの量" textAt={i => { const c = cells[i]; return c ? `${mdw(c.date)} ${dayText(c)}` : ''; }} />
      <div className="an-tools">
        <p className="an-key" aria-hidden="true">少ない{Array.from({ length: HEAT_LEVELS }, (_, i) => <i key={i} style={{ width: 5 + i * 1.6, height: 5 + i * 1.6, background: `var(--heat-${i + 1})` }} />)}多い</p>
        <TableButton onClick={() => setTable(true)} />
      </div>
      <TableSheet open={table} onClose={() => setTable(false)} table={() => ({
        title: 'この1年に記録した日', head: ['日付', 'ボリューム', 'セット数'],
        rows: [...trained].reverse().map(c => [`${c.date.getFullYear() === now.getFullYear() ? '' : `${c.date.getFullYear()}/`}${mdw(c.date)}`, c.volume > 0 ? `${formatNumber(c.volume, 0)}kg` : '自重', `${c.sets}`]),
      })} />
    </div>
  );
}
