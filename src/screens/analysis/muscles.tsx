// 部位: 1週間のセット数・最後にやってから・割合。並びはいつも同じ（胸から順に）
import { useMemo, useState, type CSSProperties } from 'react';
import { Meter, ShareBar } from '../../charts/index.ts';
import type { PartsByName, VolumeBand } from '../../coach/types.ts';
import { hasTarget } from '../../coach/weekly-sets.ts';
import { openOverlay } from '../../navigation.ts';
import { formatNumber, GhostButton, Icon, Seg } from '../../react/index.ts';
import { formatDaysAgo } from '../../stats.ts';
import type { Workout } from '../../types.ts';
import { muscleRows, shareOf, type MuscleRow, type Share } from './data.ts';
import { Scene, TableButton, TableSheet } from './parts.tsx';

type View = 'sets' | 'week' | 'month';
const VIEWS = [{ value: 'sets', label: 'セット数' }, { value: 'week', label: '今週の割合' }, { value: 'month', label: '今月の割合' }] as const;
/** 週のセット数の区切り（src/coach/weekly-sets.ts と同じ）と、目盛りの右の端 */
const EDGES = [4, 10, 20] as const, FULL = 24;
const BAND: Record<VolumeBand, string> = { low: '少なめ', maintain: '維持', range: '目安', high: '多め' };
/** これより空いた部位は、字を明るくする（日） */
const LONG = 7;
const LEVEL: Record<VolumeBand, 1 | 2 | 3 | 4> = { low: 1, maintain: 2, range: 4, high: 3 };

const setsText = (n: number): string => formatNumber(n, n % 1 ? 1 : 0);
const percent = (v: number): string => `${Math.round(v * 100)}%`;
const lastText = (r: MuscleRow): string => r.days === null ? (r.aided ? '補助だけ' : '記録なし') : r.days < 1 ? '今日' : formatDaysAgo(r.days);

export function Muscles({ workouts, partsByName, now }: { workouts: Workout[]; partsByName: PartsByName; now: Date }) {
  const [view, setView] = useState<View>('sets');
  const [table, setTable] = useState(false);
  const rows = useMemo(() => muscleRows(workouts, partsByName, now), [workouts, partsByName, now]);
  const shares = useMemo(() => ({ week: shareOf(workouts, partsByName, 'week', now), month: shareOf(workouts, partsByName, 'month', now) }), [workouts, partsByName, now]);
  const share = view === 'sets' ? null : shares[view];
  const unset = [...new Set([...shares.week.unset, ...shares.month.unset])];
  const known = rows.some(r => r.days !== null || r.sets > 0) || !shares.month.empty;

  if (!known) {
    return (
      <Scene id="muscles" title="部位のかたより">
        <p className="an-text">種目に部位を付けると、どこをどれだけやったかが、ここに出ます</p>
        <GhostButton small icon="edit" className="mt-4" onClick={() => openOverlay({ kind: 'exercises' })}>種目に部位を付ける</GhostButton>
      </Scene>
    );
  }
  return (
    <Scene id="muscles" title="部位のかたより" right={<TableButton onClick={() => setTable(true)} />}>
      <Seg className="mt-2" wide value={view} options={VIEWS} label="見るもの" onChange={setView} />
      {share ? <Groups share={share} word={view === 'week' ? '今週' : '今月'} /> : <Rest rows={rows} />}
      <Rows rows={rows} share={share} />
      <p className="an-foot">「◯日前」は、主に使う部位だけで数えています。{share ? '割合' : 'セット数'}は、補助の部位も半分で数えています{!share && '。脊柱起立筋には、セット数の決まった目安がありません'}</p>
      {unset.length > 0 && (
        <button type="button" className="an-unset" onClick={() => openOverlay({ kind: 'exercises' })}>
          <span>部位が未設定の種目は、数えていません<small>{unset.join('・')}</small></span><Icon name="next" size={20} />
        </button>
      )}
      <TableSheet open={table} onClose={() => setTable(false)} table={() => ({
        title: '部位ごとの数字', head: ['部位', '7日間', '最後', '今週', '今月'],
        rows: rows.map(r => [r.label, setsText(r.sets), lastText(r), percent(shares.week.muscles.get(r.muscle) ?? 0), percent(shares.month.muscles.get(r.muscle) ?? 0)]),
      })} />
    </Scene>
  );
}

/** いちばん空いている部位。やったことのある部位の中で、7日以上空いた所だけ */
function Rest({ rows }: { rows: MuscleRow[] }) {
  const longest = rows.filter(r => r.days !== null && r.days >= LONG).sort((a, b) => (b.days ?? 0) - (a.days ?? 0)).slice(0, 2);
  return (
    <p className="an-text an-lead">{longest.length
      ? <>いちばん空いているのは {longest.map(r => <b key={r.muscle}>{r.label}（{formatDaysAgo(r.days ?? 0)}）</b>)}</>
      : `${LONG}日以上空いた部位は、ありません`}</p>
  );
}

/** 押す・引く・脚・体幹 */
function Groups({ share, word }: { share: Share; word: string }) {
  if (share.empty) return <p className="an-text an-lead">{word}は、まだ記録がありません</p>;
  return (
    <div className="an-groups">
      <ShareBar parts={share.groups} label={share.groups.map(g => `${g.label} ${percent(g.share)}`).join('、')} />
      <ul aria-hidden="true">
        {share.groups.map((g, i) => <li key={g.id}><i data-part={i + 1} /><span>{g.label}</span><b className="num">{Math.round(g.share * 100)}<small>%</small></b></li>)}
      </ul>
    </div>
  );
}

function Rows({ rows, share }: { rows: MuscleRow[]; share: Share | null }) {
  // 割合は、いちばん大きい部位をいっぱいにして、部位どうしをくらべる
  const full = Math.max(FULL, ...rows.map(r => r.sets)), top = share ? Math.max(...share.muscles.values(), 0) || 1 : full;
  const free = rows.findIndex(r => !hasTarget(r.muscle)); // 目安のない行
  return (
    <div className="an-muscles" data-share={share ? true : undefined} style={{ '--from': EDGES[1] / full, '--to': EDGES[2] / full, '--free': free } as CSSProperties}>
      <div className="an-zone" aria-hidden="true">
        {(['low', 'maintain', 'range', 'high'] as const).map((b, i) => <span key={b} data-band={b} style={{ left: `${((EDGES[i - 1] ?? 0) + (EDGES[i] ?? full)) / 2 / full * 100}%` }}>{BAND[b]}</span>)}
        {EDGES.map(n => <em key={n} style={{ left: `${n / full * 100}%` }}>{n}</em>)}
        {(rows[free]?.sets ?? 0) < EDGES[1] && <span data-band="free" style={{ left: `${(EDGES[1] + EDGES[2]) / 2 / full * 100}%` }}>目安なし</span>}
      </div>
      <ul>
        {rows.map((r, i) => {
          const v = share ? share.muscles.get(r.muscle) ?? 0 : r.sets;
          return (
            <li key={r.muscle}>
              <span className="an-muscle"><b>{r.label}</b><small data-long={(r.days !== null && r.days >= LONG) || undefined}>{lastText(r)}</small></span>
              <Meter part={v / top} level={share || !hasTarget(r.muscle) ? 3 : LEVEL[r.band]} delay={i * 24} />
              <span className="an-value num">{share ? Math.round(v * 100) : setsText(v)}{share && <small>%</small>}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
