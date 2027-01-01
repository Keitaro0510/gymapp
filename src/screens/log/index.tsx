// 記録の画面。見た目の基準は、見本 A（docs/superpowers/specs/2026-12-30-mock-a.html）の「記録」。
// - 入力中の記録（セット・メニュー・休憩）は src/session.ts が持ち、変えるたびに端末に保存する。ここは、それを見て描くだけ
// - 休憩の終わりの合図と、画面を消さない見張りは、画面の外で動く（rest.ts）
import './log.css';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { preloadStill } from '../../avatar/avatar-still.tsx';
import { exerciseDays } from '../../coach/history.ts';
import { nextTarget } from '../../coach/progression.ts';
import { newRecord } from '../../coach/records.ts';
import { exerciseTraits } from '../../coach/traits.ts';
import type { NewRecord } from '../../coach/types.ts';
import { FormButton } from '../../forms/form-page.tsx';
import { openOverlay } from '../../navigation.ts';
import { confirmDialog, Dial, GhostButton, Icon, IconButton, NumberPad, PrimaryButton, Screen, toast, useAppState, useNow, useStore } from '../../react/index.ts';
import { addRest, draftStore, draftUnsavedStore, finishInfo, logSet, selectExercise, skipRest, type Draft } from '../../session.ts';
import { restSecOf, settingsStore } from '../../settings.ts';
import { formatClock } from '../../timer-core.ts';
import { KG_MAX, REPS_MAX, useEntry } from './entry.ts';
import { ExerciseList, PickSheet } from './exercise-list.tsx';
import { FinishSheet } from './finish-sheet.tsx';
import { dayText, itemText, lastLine, minutesText, nextStep, OVER_MS, recordsOf, restPhase, setText, stepsOf, totals } from './log-core.ts';
import { LengthSheet } from './length-sheet.tsx';
import { PlanSheet } from './plan-sheet.tsx';
import { Countdown, Effort, OverClock, RestOver, RestWater, SmallCountdown } from './rest-view.tsx';
import { restEndStore } from './rest.ts';
import { RecordFlash } from './record-flash.tsx';
import { SetSheet } from './set-sheet.tsx';
import { StaleSheet } from './stale-sheet.tsx';
import { useMoments, useSeconds } from './use-time.ts';

export function LogScreen() {
  const draft = useStore(draftStore);
  const [finishing, setFinishing] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const finish = (): void => setFinishing(true);
  return <>
    {draft.ex === null ? <StartView draft={draft} onFinish={finish} /> : <SetView draft={draft} ex={draft.ex} onFinish={finish} onEdit={setEditing} />}
    <FinishSheet open={finishing} onClose={() => setFinishing(false)} onEdit={setEditing} />
    <SetSheet id={editing} onClose={() => setEditing(null)} />
    <StaleSheet />
  </>;
}

/** 右上の「終える」。最初のセットを記録してからの時間も出す */
function FinishButton({ draft, onClick }: { draft: Draft; onClick(): void }) {
  const now = useSeconds(draft.startedAt ?? 0);
  const sec = finishInfo(draft, now).durationSec;
  if (!draft.sets.length) return null;
  return <button type="button" className="log-end" onClick={onClick}>終える<span className="num">{formatClock((sec ?? 0) * 1000)}</span></button>;
}

// ---------- 種目を選ぶ前 ----------

function StartView({ draft, onFinish }: { draft: Draft; onFinish(): void }) {
  const today = useNow();
  return (
    <Screen title="記録" sub={dayText(today)} right={<FinishButton draft={draft} onClick={onFinish} />}>
      <PrimaryButton className="mt-5" onClick={() => openOverlay({ kind: 'menu' })}>今日のメニューを組む</PrimaryButton>
      <h2 className="mt-7 mb-2 text-17 font-semibold">種目を選んで始める</h2>
      <ExerciseList />
    </Screen>
  );
}

// ---------- 種目を選んだあと ----------

/** ボタンが入れ替わった直後の、二度押しを受けない時間 */
const GUARD_MS = 500;
function useGuard(mode: string): (fn: () => void) => () => void {
  const last = useRef(mode), since = useRef(-Infinity);
  useLayoutEffect(() => { if (last.current !== mode) { last.current = mode; since.current = performance.now(); } }, [mode]);
  return fn => () => { if (performance.now() - since.current >= GUARD_MS) fn(); };
}

function SetView({ draft, ex, onFinish, onEdit }: { draft: Draft; ex: string; onFinish(): void; onEdit(id: string): void }) {
  const { workouts, partsByName, exerciseInfos } = useAppState();
  const settings = useStore(settingsStore), unsaved = useStore(draftUnsavedStore);
  const today = useNow();
  const { sets, plan, rest } = draft;
  const [sheet, setSheet] = useState<'pick' | 'plan' | 'length' | null>(null);
  const [pad, setPad] = useState<'kg' | 'reps' | null>(null);
  /** 「もう1セット」を押した所（種目とセット数）。その間は、次の種目をすすめない */
  const [more, setMore] = useState('');
  /** 休憩のまま、数字を直している */
  const [peek, setPeek] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  /** いま知らせている自己ベスト */
  const [best, setBest] = useState<NewRecord | null>(null);

  // 種目のこと
  const parts = partsByName.get(ex), info = exerciseInfos.find(e => e.name === ex);
  const days = useMemo(() => exerciseDays(workouts, ex), [workouts, ex]);
  const { kind, equipment, step: kgStep } = exerciseTraits(ex, parts, days, settings.stepByExercise[ex]);
  const target = useMemo(
    () => nextTarget(workouts, ex, parts, settings.goal, today, settings.stepByExercise[ex], settings.goalChosen),
    [workouts, ex, parts, settings, today],
  );
  const last = useMemo(() => lastLine(workouts, ex, today), [workouts, ex, today]);
  const mine = sets.filter(s => s.ex === ex);
  const records = useMemo(() => recordsOf(workouts, sets), [workouts, sets]);
  const bodyweight = equipment === 'bodyweight' || [...mine, ...days.flatMap(d => d.sets)].some(s => s.kg === 0);
  const restSec = restSecOf(ex, kind, settings);

  // メニューの進み
  const steps = useMemo(() => stepsOf({ plan, sets }), [plan, sets]);
  const step = steps.find(s => s.item.ex === ex), next = nextStep(steps, ex);
  const spot = `${ex}#${mine.length}`;
  const done = Boolean(step?.full) && more !== spot;

  // 休憩
  const now = useMoments(rest?.endsAt ?? 0, (rest?.endsAt ?? 0) + OVER_MS + 1);
  const phase = restPhase(rest, now), on = phase === 'on';
  const face = on && (!peek || done) ? 'rest' : done ? 'done' : 'entry';
  const bar = done ? 'done' : face;
  const guard = useGuard(`${face}/${bar}`);
  const rang = useStore(restEndStore), [heard] = useState(rang);

  const [entry, setEntry] = useEntry(draft, ex, workouts);
  const record = (): void => {
    try {
      const set = logSet({ ex, ...entry, restSec });
      setMore(''); setPeek(false); setAdded(set.id);
      setBest(newRecord(workouts, sets, set));
    } catch { toast('重さと回数を、もう一度確かめてください'); }
  };
  const onRecord = (): void => {
    if (entry.kg > 0 || bodyweight) record();
    else void confirmDialog({ title: '0kg のまま記録しますか？', body: '重さを使わない種目なら、そのままどうぞ', ok: '自重で記録' }).then(ok => { if (ok) record(); });
  };
  const addSet = (): void => { setMore(spot); setPeek(false); };

  useEffect(preloadStill, []); // 自己ベストの体の絵を、先に読んでおく
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { list.current?.scrollTo(0, list.current.scrollHeight); }, [ex, mine.length]);

  const n = mine.length + 1, lastSet = sets.at(-1);
  const reason = mine.length ? null : step?.item.reason ?? target?.reason ?? (bodyweight ? null : '10回くらいで、あと2回できそうな重さから始めましょう');
  const chars = [...ex].reduce((w, c) => w + (/[\x20-\x7e｡-ﾟ]/.test(c) ? .58 : 1), 0);
  const sum = totals(sets), left = steps.filter(s => !s.full).length;
  /** いちばん下の行（押すとメニュー。メニューがなければ、種目を選ぶ） */
  const below = !plan.length ? ['種目を替える', '種目を選ぶ']
    : done || !left ? ['今日のメニュー', left ? `あと${left}種目` : '全部終わりました']
      : next ? ['次の種目', `${next.item.ex} ${next.item.kg <= 0 && next.item.change === 'first' ? '（はじめて）' : itemText(next.item)}`] : ['今日のメニュー', 'これが最後の種目です'];
  return (
    <Screen
      scroll={false} className={`log ${on ? 'resting' : ''}`}
      title={<button type="button" className="log-name" style={{ '--chars': chars } as CSSProperties} aria-label={`${ex}。押すと種目を替える`} onClick={() => setSheet('pick')}><span>{ex}</span><Icon name="down" size={18} /></button>}
      right={<FinishButton draft={draft} onClick={onFinish} />}
    >
      <RestWater rest={on ? rest : null} />
      {rang !== heard && <i key={rang} className="log-flash" aria-hidden="true" />}
      <div className="log-prev">
        <div className="min-w-0 flex-1">
          {last ? <>
            <p>前回 {last.when}<span>{last.count}セット</span></p>
            <p className="num">{last.groups.map((g, i) => <span key={i} className={g.top ? 'top' : ''}>{g.text}</span>)}</p>
          </> : <p>この種目の記録は、まだありません</p>}
        </div>
        <FormButton ex={ex} className="log-form" />
        {info && <IconButton name="note" label="この種目のやり方・メモ" className={info.notes || info.videoUrl ? 'log-has' : ''} onClick={() => openOverlay({ kind: 'exercise', id: info.id })} />}
      </div>
      {unsaved && <p className="log-unsaved" role="alert" data-busy=""><Icon name="alert" size={20} />入力した記録を、この端末に保存できていません。閉じる前に「終える」から保存してください</p>}

      <div className="log-sets" ref={list}>
        {mine.map((s, i) => (
          <button key={s.id} type="button" className={`log-set ${s.id === added ? 'new' : ''}`} aria-label={`${i + 1}セット目 ${setText(s)}回${s.rpe === null ? '' : ` きつさ${s.rpe}`}。押すと直せます`} onClick={() => onEdit(s.id)}>
            <span>{i + 1}セット目</span>
            <b className="num">{setText(s)}</b>
            <span className="log-marks">{s.note && <Icon name="note" size={18} />}{s.rpe !== null && <span>きつさ {s.rpe}</span>}<Icon name={records.has(s.id) ? 'trophy' : 'check'} size={20} /></span>
          </button>
        ))}
        <div className="log-set now">
          <span>{n}セット目</span>
          {step ? <span>{n <= step.item.sets ? `${on ? 'このあと' : 'いま'}（全${step.item.sets}セット）` : '追加のセット'}</span>
            : target ? <button type="button" className="log-target" aria-pressed={entry.kg === target.kg && entry.reps === target.reps} onClick={() => setEntry({ kg: target.kg, reps: target.reps })}>目安 {setText(target)}</button>
              : <span>{on ? 'このあと' : 'いま'}</span>}
          <button type="button" className="log-length" aria-label={`レストの長さ ${formatClock(restSec * 1000)}`} onClick={() => setSheet('length')}><Icon name="timer" size={18} />
            {phase === 'over' && face === 'entry' && rest && <span className="log-over-row"><small className="text-14">終わり </small><OverClock endsAt={rest.endsAt} /></span>}
            <span className="log-length-sec">{formatClock(restSec * 1000)}</span>
          </button>
        </div>
        {reason && <p className="log-reason">{reason}</p>}
      </div>

      <div className="log-stage" data-busy={on ? '' : undefined}>
        <div className="log-face log-entry" inert={face !== 'entry'}>
          {on && face === 'entry' && rest && <button type="button" className="log-peek" onClick={() => setPeek(false)}>レスト <SmallCountdown endsAt={rest.endsAt} /></button>}
          {phase === 'over' && face === 'entry' && rest && <RestOver endsAt={rest.endsAt} />}
          <Dial label="重さ" unit="kg" value={entry.kg} step={kgStep} min={0} max={KG_MAX} zeroText={bodyweight ? '自重' : undefined} onChange={kg => setEntry({ kg })} onTapNumber={() => setPad('kg')} />
          <Dial label="回数" unit="回" value={entry.reps} step={1} min={1} max={REPS_MAX} onChange={reps => setEntry({ reps })} onTapNumber={() => setPad('reps')} />
        </div>
        <div className="log-face log-rest" inert={face !== 'rest'}>
          {on && rest && <>
            {lastSet && <Effort set={lastSet} other={lastSet.ex !== ex} onMemo={() => onEdit(lastSet.id)} />}
            <p className="log-rest-label">レスト</p>
            <Countdown endsAt={rest.endsAt} />
            {done
              ? <p className="text-16">{next ? <>次は {next.item.ex} <span className="inline-block">{itemText(next.item)}</span></> : 'メニューは、これで全部です'}</p>
              : <button type="button" className="log-after" onClick={guard(() => setPeek(true))}>次は {n}セット目 {setText(entry)}回<Icon name="edit" size={18} /></button>}
          </>}
        </div>
        <div className="log-face log-turn" inert={face !== 'done'}>
          {done && !on && (next ? <>
            <p className="text-16 text-ice">次は</p>
            <p className="log-turn-name">{next.item.ex}</p>
            <p className="num text-[28px]">{itemText(next.item)}<small className="font-sans text-16 text-ice">　{next.item.sets - next.done}セット</small></p>
            <p className="text-14 text-ice">{next.item.reason}</p>
          </> : <>
            <p className="log-turn-name">メニューは、これで全部です</p>
            <p className="text-16 text-ice">{[`${sum.exercises.length}種目・${sum.sets}セット`, minutesText(finishInfo(draft, now).durationSec)].filter(Boolean).join('・')}</p>
          </>)}
        </div>
      </div>

      <div className="log-act">
        <div inert={bar !== 'entry'}><PrimaryButton onClick={guard(onRecord)}>セットを記録</PrimaryButton></div>
        <div className="log-pair" inert={bar !== 'rest'}>
          <GhostButton onClick={guard(() => addRest(30))}>+30秒</GhostButton>
          <GhostButton onClick={guard(skipRest)}>とばす</GhostButton>
        </div>
        <div className="log-pair wide" inert={bar !== 'done'}>
          <GhostButton onClick={guard(addSet)}>もう1セット</GhostButton>
          {next
            ? <PrimaryButton onClick={guard(() => selectExercise(next.item.ex))}><span className="min-w-0">次の種目へ<small className="block truncate">{next.item.ex}</small></span></PrimaryButton>
            : <PrimaryButton onClick={guard(onFinish)}>記録を終える</PrimaryButton>}
        </div>
      </div>
      <button type="button" className="log-next" onClick={() => setSheet(plan.length ? 'plan' : 'pick')}>
        <span className="min-w-0"><small>{below[0]}</small><b className="truncate">{below[1]}</b></span><Icon name="next" size={22} />
      </button>

      {best && <RecordFlash key={added} record={best} parts={parts} onDone={() => setBest(null)} />}
      <NumberPad open={pad !== null} title={pad === 'reps' ? '回数' : '重さ'} unit={pad === 'reps' ? '回' : 'kg'} value={pad === 'reps' ? entry.reps : entry.kg} decimals={pad === 'kg'} onClose={() => setPad(null)}
        onDone={v => { setEntry(pad === 'reps' ? { reps: Math.max(1, v) } : { kg: v }); setPad(null); }} />
      <PickSheet open={sheet === 'pick'} onClose={() => setSheet(null)} />
      <PlanSheet open={sheet === 'plan'} onClose={() => setSheet(null)} onPick={() => setSheet('pick')} />
      <LengthSheet open={sheet === 'length'} onClose={() => setSheet(null)} ex={ex} kind={kind} />
    </Screen>
  );
}
