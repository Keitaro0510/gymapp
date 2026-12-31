// 種目を選ぶ: 検索・部位ごと・最近の順・その場で追加。記録を始める画面と、種目名を押したシートの両方で使う
import { useMemo, useState } from 'react';
import { MENU_PARTS, PART_LABEL, partOf } from '../../coach/parts.ts';
import type { MenuPart } from '../../coach/types.ts';
import { addExerciseChanges } from '../../gym-rows.ts';
import { DEFAULT_PARTS } from '../../muscles.ts';
import { openOverlay } from '../../navigation.ts';
import { Chip, formatNumber, GhostButton, Icon, Sheet, toast, useAppState, useNow, useStore } from '../../react/index.ts';
import { draftStore, selectExercise } from '../../session.ts';
import { state } from '../../state.ts';
import { formatDaysAgo, daysBetween } from '../../stats.ts';
import { commit, newId } from '../../sync.ts';
import { findExercises, pickRows, suggestNames, type PickRow } from './log-core.ts';

/** 登録していない種目を足して、選ぶ */
function addAndSelect(name: string, onPicked: () => void): void {
  if (!commit(rows => addExerciseChanges(rows, name, newId))) return; // 理由は、上の知らせに出る
  selectExercise(name);
  const added = state.exerciseInfos.find(e => e.name === name);
  if (added && !added.primary) toast(`${name}を足しました`, { label: '部位を決める', onClick: () => openOverlay({ kind: 'exercise', id: added.id }) });
  onPicked();
}

function Pick({ row, current, today, onPick }: { row: PickRow; current: boolean; today: Date; onPick(): void }) {
  const part = row.part && PART_LABEL[row.part];
  const when = row.today ? `今日 ${row.today}セット` : row.last ? formatDaysAgo(daysBetween(row.last.at, today)) : 'まだ記録なし';
  return (
    <button type="button" className="row log-pick" aria-current={current || undefined} onClick={onPick}>
      <span className="min-w-0 flex-1">
        <span className="row-title block">{row.name}</span>
        <span className="row-sub block">{[when, part].filter(Boolean).join('・')}</span>
      </span>
      {row.last && <span className="num log-pick-last">
        {row.last.kg > 0 ? <>{formatNumber(row.last.kg)}<small>kg</small></> : <em>自重</em>}<i>×</i>{row.last.reps}
      </span>}
    </button>
  );
}

export function ExerciseList({ onPicked = () => {} }: { onPicked?(): void }) {
  const { exerciseInfos, workouts } = useAppState();
  const { sets, ex } = useStore(draftStore);
  const today = useNow();
  const [query, setQuery] = useState('');
  const [part, setPart] = useState<MenuPart | 'all' | 'none'>('all');
  const [others, setOthers] = useState(false);
  const rows = useMemo(() => pickRows({ infos: exerciseInfos, workouts, sets }), [exerciseInfos, workouts, sets]);
  const inPart = (p: MenuPart | null): boolean => part === 'all' || (part === 'none' ? p === null : p === part);
  const shown = findExercises(rows, query).filter(r => inPart(r.part));
  const partOfDefault = (name: string): MenuPart | null => { const m = DEFAULT_PARTS[name]?.primary; return m ? partOf(m) : null; };
  const suggested = suggestNames(query, rows.map(r => r.name)).filter(name => inPart(partOfDefault(name)));
  const typed = query.trim();
  const isNew = typed !== '' && !rows.some(r => r.name === typed) && !(typed in DEFAULT_PARTS);
  const open = others || typed !== '' || part !== 'all' || !rows.length;
  return (
    <div className="log-list">
      <label className="log-search"><Icon name="search" size={20} />
        <input type="search" enterKeyHint="search" autoComplete="off" placeholder="種目をさがす・足す" aria-label="種目をさがす・足す" value={query} onChange={e => setQuery(e.target.value)} />
      </label>
      <div className="log-parts" data-scroll-x="" data-base-ui-swipe-ignore="x" role="group" aria-label="部位でしぼる">
        <Chip selected={part === 'all'} onClick={() => setPart('all')}>すべて</Chip>
        {MENU_PARTS.map(p => <Chip key={p.id} selected={part === p.id} onClick={() => setPart(part === p.id ? 'all' : p.id)}>{p.label}</Chip>)}
        {rows.some(r => r.part === null) && <Chip selected={part === 'none'} onClick={() => setPart(part === 'none' ? 'all' : 'none')}>部位なし</Chip>}
      </div>
      {shown.map(r => <Pick key={r.id} row={r} current={r.name === ex} today={today} onPick={() => { selectExercise(r.name); onPicked(); }} />)}
      {isNew && <button type="button" className="row log-add" onClick={() => addAndSelect(typed, onPicked)}><Icon name="plus" size={22} /><span className="row-title">「{typed}」を新しい種目として足す</span></button>}
      {open && suggested.length > 0 && <>
        <p className="log-list-head">{rows.length ? 'まだ足していない種目' : '最初の種目を選びましょう。あとから足せます'}</p>
        {suggested.map(name => {
          const p = partOfDefault(name);
          return (
            <button key={name} type="button" className="row log-add" aria-label={`${name}を足して選ぶ`} onClick={() => addAndSelect(name, onPicked)}>
              <Icon name="plus" size={22} /><span className="row-title min-w-0 flex-1">{name}</span>{p && <span className="row-sub">{PART_LABEL[p]}</span>}
            </button>
          );
        })}
      </>}
      {!open && <button type="button" className="row log-add" onClick={() => setOthers(true)}><Icon name="plus" size={22} /><span className="row-title">ほかの種目を足す</span></button>}
      {open && !shown.length && !suggested.length && !isNew && <p className="py-8 text-center text-14 text-ice">この部位の種目は、まだありません</p>}
    </div>
  );
}

export function PickSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const { plan } = useStore(draftStore);
  return (
    <Sheet open={open} onClose={onClose} title="種目を選ぶ" className="log-tall">
      <ExerciseList onPicked={onClose} />
      {!plan.length && <GhostButton small icon="list" className="my-5" onClick={() => { onClose(); openOverlay({ kind: 'menu' }); }}>今日のメニューを組む</GhostButton>}
    </Sheet>
  );
}
