// 伸び: 選んだ種目の最高重量。指でなぞると、上の大きな数字がその日の値に変わる
import { useDeferredValue, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Figure, LineChart, Sparkline, type LinePoint } from '../../charts/index.ts';
import { detectPlateau, plateauReport } from '../../coach/plateau.ts';
import type { PartsByName, PlateauResult } from '../../coach/types.ts';
import { formatNumber, GhostButton, Icon, Seg, Sheet } from '../../react/index.ts';
import { daysBetween, exercisesByFrequency } from '../../stats.ts';
import type { Workout } from '../../types.ts';
import { bestIn, exerciseSeries, firstVisible, growthOf, recordsOf, windowOf, type BestRange, type DayBest, type ExerciseSeries } from './data.ts';
import { dateText, emOf, endText, gainText, mdw, setText } from './format.ts';
import { TableButton, TableSheet, type Table } from './parts.tsx';
import { prefs } from './prefs.ts';

const RANGES = [{ value: '3m', label: '3か月' }, { value: 'all', label: '全期間' }] as const;
/** 停滞の見分けに要る回数（src/coach/plateau.ts と同じ） */
const JUDGE = 8;

export function Growth({ workouts, partsByName, now, name }: { workouts: Workout[]; partsByName: PartsByName; now: Date; name: string }) {
  const series = useMemo(() => exerciseSeries(workouts, name), [workouts, name]);
  const report = useMemo(() => detectPlateau(workouts, name, now, partsByName), [workouts, name, now, partsByName]);
  return (
    <section id="an-growth" data-scene="growth" aria-label="伸び">
      <Hero key={name} series={series} report={report} now={now} />
      <Insight workouts={workouts} series={series} report={report} now={now} />
      <Steps series={series} now={now} />
    </section>
  );
}

// ---------- 主役の数字と線 ----------

function Hero({ series, report, now }: { series: ExerciseSeries; report: PlateauResult; now: Date }) {
  const { days, unit } = series;
  const [range, setRange] = useState<BestRange>(prefs.range);
  const [picked, setPicked] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const [hint, setHint] = useState(() => !prefs.knowsScrub());
  // 開いた直後は、最初の値から。線が引かれるのに合わせて、数字が今の最高まで上がる（動きを減らす設定では、はじめから今の最高）
  const [risen, setRisen] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => { const t = setTimeout(() => setRisen(true), 120); return () => clearTimeout(t); }, []);

  const from3m = firstVisible(days, '3m', now);
  const both = from3m > 0 && from3m < days.length; // どちらも同じ記録になるときは、切り替えを出さない
  const shown: BestRange = both ? range : 'all';
  const from = shown === '3m' ? from3m : 0;
  const best = bestIn(days, from);
  const at = picked ?? best, day = days[at];

  const points = useMemo(() => days.map((d): LinePoint => ({ t: d.date.getTime(), v: d.v, mark: d.pr })), [days]);
  const spans = useMemo(() => [windowOf(days, '3m', now), windowOf(days, 'all', now)], [days, now]);
  const end = spans[1]?.to ?? 0;
  const judged = days[Math.max(0, days.length - report.sessions)];
  const stuck = report.status === 'plateau' || report.status === 'decline';
  const shade = stuck && judged ? { from: judged.date.getTime(), to: days[days.length - 1]?.date.getTime() ?? 0, text: `直近の${report.sessions}回` } : null;
  if (!day) return null;

  const select = (i: number | null): void => {
    setPicked(i);
    if (hint && i !== null) { setHint(false); prefs.setKnowsScrub(); }
  };
  const rows = (): Table => ({
    title: `${series.name}の記録`, head: ['日付', unit === 'kg' ? '最高重量' : '最多回数', '更新'],
    rows: [...days].reverse().map(d => [dateText(d.date, now), setText(series, d), d.pr ? gainText(series, d) : '']),
  });
  return (
    <>
      <div className="an-hero" style={{ '--em': emOf(days.map(d => formatNumber(d.v))) } as CSSProperties}>
        <Figure className="an-number" value={risen || picked !== null ? day.v : days[from]?.v ?? day.v} unit={unit} maxDecimals={2} quick={picked !== null} />
        <div className="an-side">
          {picked !== null && day.pr && <b>{gainText(series, day)} 更新</b>}
          <span>{picked !== null ? dateText(day.date, now) : `${dateText(day.date, now)} ${day.pr ? 'に更新' : 'の記録'}`}</span>
          {unit === 'kg' && <small>{day.kg > 0 ? `× ${formatNumber(day.reps)}回` : `自重 × ${formatNumber(day.reps)}回`}</small>}
        </div>
      </div>
      <div className="an-bleed">
        <LineChart
          points={points} spans={spans} span={shown === '3m' ? 0 : 1} rest={best} selected={picked} onSelect={select} shade={shade}
          label={`${series.name}の${unit === 'kg' ? '最高重量' : '最多回数'}の推移`} textAt={i => { const d = days[i]; return d ? `${mdw(d.date)} ${setText(series, d)}${d.pr ? ` ${gainText(series, d)}更新` : ''}` : ''; }}
          startText={days.length > 1 ? i => `${formatNumber(days[i]?.v ?? 0)}${unit}` : undefined}
          endText={endText(end, now)}
        />
      </div>
      <div className="an-tools">
        {both ? <Seg value={range} options={RANGES} label="見る期間" onChange={v => { setPicked(null); setRange(v); prefs.setRange(v); }} /> : <span />}
        {hint && days.length > 1 ? <p className="an-outside">線をなぞると、その日の値が出ます</p> : <Outside days={days} series={series} from={from} best={best} now={now} />}
        <TableButton onClick={() => setTable(true)} />
      </div>
      <TableSheet open={table} onClose={() => setTable(false)} table={rows} />
    </>
  );
}

/** 3か月で見ているときに、それより前の最高のほうが上なら添える */
function Outside({ days, series, from, best, now }: { days: DayBest[]; series: ExerciseSeries; from: number; best: number; now: Date }) {
  const all = days[series.best], here = days[best];
  if (!from || !all || !here || all.v <= here.v) return null;
  return <p className="an-outside">全期間の最高<br /><b>{formatNumber(all.v)}{series.unit}</b>（{dateText(all.date, now)}）</p>;
}

// ---------- 停滞・伸び ----------

function Insight({ workouts, series, report, now }: { workouts: Workout[]; series: ExerciseSeries; report: PlateauResult; now: Date }) {
  const growth = useMemo(() => growthOf(workouts, series.name), [workouts, series.name]);
  const last = series.days[series.days.length - 1];
  if (!last) return null;
  if ((report.status === 'plateau' || report.status === 'decline') && report.headline) {
    return (
      <aside className="an-bleed an-band">
        <h2>{report.headline}</h2>
        {report.detail && <p>{report.detail}</p>}
        {report.advice && <p className="an-try"><b>ためすなら</b><span>{report.advice}</span></p>}
      </aside>
    );
  }
  if (report.status === 'progress' && growth) {
    return (
      <aside className="an-bleed an-band an-up">
        <div><h2>伸びています</h2><p>前の4回 {growth.from}<br />直近の4回 {growth.to}</p></div>
        <span className="num">+{formatNumber(growth.gain)}<small>{growth.unit}</small></span>
      </aside>
    );
  }
  const left = JUDGE - series.days.length;
  if (left > 0) return <aside className="an-bleed an-band"><h2>あと{left}回で、伸びが見えてきます</h2><p>{JUDGE}回分の記録がそろうと、直近の4回と、その前の4回をくらべます</p></aside>;
  const gap = daysBetween(last.date, now);
  if (gap > 28) return <aside className="an-bleed an-band"><h2>最後にやったのは {gap}日前</h2><p>{dateText(last.date, now)} の {setText(series, last)}</p></aside>;
  return null;
}

// ---------- 更新の階段 ----------

const STEPS = 5;

/** 最高重量を更新した日。古い順に、1段ずつ上がる。段の高さは、上がった重さのとおり */
function Steps({ series, now }: { series: ExerciseSeries; now: Date }) {
  const list = recordsOf(series, STEPS).reverse(), first = series.days[0];
  if (!first) return null;
  if (!list.length) return <p className="an-first">最初の記録 <b>{setText(series, first)}</b>（{dateText(first.date, now)}）を超えると、ここに段ができます</p>;
  const lo = (list[0]?.v ?? 0) - (list[0]?.gain ?? 0), hi = list[list.length - 1]?.v ?? 1;
  return (
    <ol className="an-steps" data-long={list.some(d => formatNumber(d.v).length > 4) || undefined} aria-label={`${series.unit === 'kg' ? '最高重量' : '最多回数'}を更新した日`}>
      {list.map((d, i) => (
        <li key={d.date.getTime()} style={{ '--up': (d.v - lo) / (hi - lo || 1), '--i': i } as CSSProperties}>
          <span className="an-step-top"><b className="num">{formatNumber(d.v)}{series.unit === '回' && <small>回</small>}</b>{series.unit === 'kg' && <small>× {formatNumber(d.reps)}回</small>}</span>
          <i><em>{gainText(series, d)}</em></i>
          <time>{dateText(d.date, now)}</time>
        </li>
      ))}
    </ol>
  );
}

// ---------- ほかの種目 ----------

const FEW = 3;

/** ほかの種目の、横ばい・下がり気味と、伸び。押すと、その種目が上の主役になる */
export function Others({ workouts, partsByName, now, name, onPick }: { workouts: Workout[]; partsByName: PartsByName; now: Date; name: string; onPick(name: string): void }) {
  const [all, setAll] = useState(false);
  const { stuck, up } = useMemo(() => {
    const rest = plateauReport(workouts, now, partsByName).filter(r => r.exercise !== name);
    return {
      stuck: rest.filter(r => (r.status === 'plateau' || r.status === 'decline') && r.headline),
      up: rest.filter(r => r.status === 'progress').flatMap(r => { const g = growthOf(workouts, r.exercise); return g ? [{ name: r.exercise, ...g }] : []; })
        .sort((a, b) => Number(a.unit === '回') - Number(b.unit === '回') || b.gain - a.gain),
    };
  }, [workouts, partsByName, now, name]);
  if (!stuck.length && !up.length) return null;
  const ups = all ? up : up.slice(0, FEW), stucks = all ? stuck : stuck.slice(0, FEW);
  const hidden = up.length + stuck.length - ups.length - stucks.length;
  return (
    <div className="an-others">
      {ups.map(g => (
        <button key={g.name} type="button" className="an-grow" onClick={() => onPick(g.name)}>
          <span><b>{g.name}</b><small>{g.from} → {g.to}</small></span>
          <span className="num">+{formatNumber(g.gain)}<small>{g.unit}</small></span>
        </button>
      ))}
      {stucks.map(r => (
        <button key={r.exercise} type="button" className="an-grow an-flat" onClick={() => onPick(r.exercise)}>
          <span><b>{r.exercise}</b><small>{r.headline}</small></span>
          <Icon name="next" size={20} />
        </button>
      ))}
      {hidden > 0 && <GhostButton small className="mx-auto mt-3" onClick={() => setAll(true)}>ほかの{hidden}種目も見る</GhostButton>}
    </div>
  );
}

// ---------- 種目を選ぶ ----------

export function Picker({ open, onClose, workouts, now, name, onPick }: { open: boolean; onClose(): void; workouts: Workout[]; now: Date; name: string; onPick(name: string): void }) {
  return <Sheet open={open} onClose={onClose} title="種目を選ぶ"><PickerList {...{ workouts, now, name, onPick }} /></Sheet>;
}

function PickerList({ workouts, now, name, onPick }: { workouts: Workout[]; now: Date; name: string; onPick(name: string): void }) {
  const names = useMemo(() => exercisesByFrequency(workouts), [workouts]);
  // シートが出る動きを先に始めて、線は少しあとから入れる（種目が多くても、引っかからないように）
  const lines = useDeferredValue(useMemo(() => new Map(names.map(n => [n.name, exerciseSeries(workouts, n.name)])), [names, workouts]));
  return (
    <ul className="an-pick">
      {names.map(({ name: ex, days }) => {
        const s = lines.get(ex), best = s?.days[s.best], last = s?.days[s.days.length - 1];
        return (
          <li key={ex}>
            <button type="button" aria-pressed={ex === name} onClick={() => onPick(ex)}>
              <span><b>{ex}</b><small>{days}日{last ? `・最後は ${dateText(last.date, now)}` : ''}</small></span>
              {s && <Sparkline values={s.days.map(d => d.v)} width={58} />}
              {s && best && <em className="num">{formatNumber(best.v)}<small>{s.unit}</small></em>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
