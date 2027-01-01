// 種目のページ: 最高の重さと効く部位・動画・やり方のメモ・刻みとレスト・最近の記録
import { useMemo, useState, type ReactNode } from 'react';
import { exerciseDays, kgText } from '../../coach/history.ts';
import { isSafeLink, normalizeVideoUrl, NOTES_MAX, youtubeSearchUrl } from '../../exercise-detail.ts';
import type { ExerciseInfo } from '../../gym-rows.ts';
import { closeOverlay, goTab } from '../../navigation.ts';
import { Empty, GhostButton, Icon, Section, SubPage, TextArea, TextField, useAppState, useNow, type IconName } from '../../react/index.ts';
import { selectExercise } from '../../session.ts';
import { commit } from '../../sync.ts';
import { notesChanges, videoChanges } from './detail.ts';
import { Hero } from './hero.tsx';
import { Duration, RestSheet, StepSheet, usePace } from './pace.tsx';
import { PartsSheet } from './parts-sheet.tsx';
import { bestOf, dateText, setRuns } from './recent.ts';
import { askRemove } from './remove.ts';
import { useAutoSave } from './use-auto-save.ts';

export function ExercisePage({ id }: { id: string }) {
  const info = useAppState().exerciseInfos.find(e => e.id === id);
  return (
    <SubPage title={info?.name ?? '種目'} onClose={closeOverlay}>
      {info
        ? <Detail key={id} info={info} />
        : <Empty title="この種目は、一覧にありません" body="別の端末で消したのかもしれません。同じ名前で足すと、前の記録とつながります" action={{ label: 'もどる', onClick: closeOverlay }} />}
    </SubPage>
  );
}

function Detail({ info }: { info: ExerciseInfo }) {
  const { workouts } = useAppState();
  const now = useNow();
  const [sheet, setSheet] = useState<'parts' | 'step' | 'rest' | null>(null);
  const best = useMemo(() => bestOf(workouts, info.name), [workouts, info.name]);
  const close = (): void => setSheet(null);
  return <>
    <Hero info={info} best={best} now={now} onParts={() => setSheet('parts')} />
    <HowTo info={info} />
    <PaceNumbers ex={info.name} onStep={() => setSheet('step')} onRest={() => setSheet('rest')} />
    <Recent ex={info.name} now={now} bestDate={best?.date ?? null} />
    <button type="button" className="mt-10 h-12 w-full text-16 text-warn" onClick={() => { void askRemove(info, closeOverlay); }}>この種目を消す</button>
    <PartsSheet info={info} open={sheet === 'parts'} onClose={close} />
    <StepSheet ex={info.name} open={sheet === 'step'} onClose={close} />
    <RestSheet ex={info.name} open={sheet === 'rest'} onClose={close} />
  </>;
}

// ---------- 動画とメモ ----------

const NOT_SAVED = '保存できませんでした';

function HowTo({ info }: { info: ExerciseInfo }) {
  const notes = useAutoSave(info.notes, text => (commit(rows => notesChanges(rows, info.id, text)) ? null : NOT_SAVED));
  const video = useAutoSave(info.videoUrl ?? '', text => {
    try { normalizeVideoUrl(text); } catch (e) { return e instanceof Error ? e.message : String(e); }
    return commit(rows => videoChanges(rows, info.id, text)) ? null : NOT_SAVED;
  });
  const left = NOTES_MAX - notes.value.length;
  return <>
    <div className="mt-5 flex flex-wrap gap-2">
      {isSafeLink(info.videoUrl) && <OutLink href={info.videoUrl} icon="play">動画を開く</OutLink>}
      <OutLink href={youtubeSearchUrl(info.name)} icon="search">YouTube で検索</OutLink>
    </div>
    <div className="mt-7 flex flex-col gap-5">
      <TextArea
        label="やり方のメモ" rows={4} maxLength={NOTES_MAX} placeholder={'例:\n・肩甲骨を寄せて、胸を張る\n・足で床を踏む\n・よくある間違い: 肘を開きすぎる'}
        value={notes.value} onChange={notes.onChange} onBlur={notes.onBlur} error={notes.error}
        note={left <= 300 ? `あと${left}文字書けます` : notes.done ? '保存しました' : '書いたら、そのまま保存されます'}
      />
      <TextField
        label="動画のリンク" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" placeholder="https://www.youtube.com/watch?v=…"
        value={video.value} onChange={video.onChange} onBlur={video.onBlur} error={video.error} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        // iPhone は、字の入る線だけを見える所に入れるので、欄の下と説明が、キーボードに隠れる。画面にキーボードの出ないパソコンでは、押した所がずれるだけなので、しない
        onFocus={e => { if (matchMedia('(pointer: coarse)').matches) e.currentTarget.scrollIntoView({ block: 'center' }); }}
        note={video.done ? '保存しました' : '貼っておくと、上の「動画を開く」から、すぐ見られます'}
      />
    </div>
  </>;
}

function OutLink({ href, icon, children }: { href: string; icon: IconName; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-small flex-1 px-3 whitespace-nowrap active:scale-95"><Icon name={icon} />{children}</a>;
}

// ---------- 刻みとレスト ----------

function PaceNumbers({ ex, onStep, onRest }: { ex: string; onStep(): void; onRest(): void }) {
  const pace = usePace(ex);
  return (
    <div className="mt-9 grid grid-cols-2 border-y border-line">
      <button type="button" className="py-4 text-left" onClick={onStep}>
        <span className="block text-14 text-ice">重さの刻み</span>
        <span className="num mt-1.5 block text-[48px]">{kgText(pace.step)}<small className="ml-[.1em] text-17 font-light text-ice">kg</small></span>
        <span className="mt-1.5 block text-13 text-mist">{pace.ownStep ? '自分で決めた値' : '自動'}</span>
      </button>
      <button type="button" className="border-l border-line py-4 pl-5 text-left" onClick={onRest}>
        <span className="block text-14 text-ice">レスト</span>
        <Duration sec={pace.rest} className="mt-1.5 block text-[48px]" />
        <span className="mt-1.5 block text-13 text-mist">{pace.ownRest ? 'この種目だけの長さ' : pace.autoRestLabel}</span>
      </button>
    </div>
  );
}

// ---------- 最近の記録 ----------

const FIRST = 5, MORE = 20;

function Recent({ ex, now, bestDate }: { ex: string; now: Date; bestDate: Date | null }) {
  const { workouts } = useAppState();
  const days = useMemo(() => exerciseDays(workouts, ex).reverse(), [workouts, ex]);
  const [count, setCount] = useState(FIRST);
  if (!days.length) {
    return <Section title="最近の記録"><Empty title="まだ記録がありません" body="1回目を記録すると、ここに重さと回数が並びます" action={{ label: 'この種目を記録する', onClick() { selectExercise(ex); goTab('log'); } }} /></Section>;
  }
  const rest = days.length - count;
  return (
    <Section title="最近の記録" right={<span className="text-14 text-ice">全部で{days.length}日</span>}>
      <ul>
        {days.slice(0, count).map(({ date, sets }) => (
          <li key={date.getTime()} className="row min-h-0 items-baseline py-3">
            <span className="flex-none text-14 text-ice">{dateText(date, now)}{date.getTime() === bestDate?.getTime() && <span className="ml-1.5 text-13 font-semibold text-snow">最高</span>}</span>
            <span className="min-w-0 flex-1 text-right text-16">{setRuns(sets).map((r, i) => <span key={i} className="block">{r.weight} × {r.reps}</span>)}</span>
          </li>
        ))}
      </ul>
      {rest > 0 && <GhostButton small className="mx-auto mt-4" onClick={() => setCount(n => n + MORE)}>前の記録も見る（あと{rest}日）</GhostButton>}
    </Section>
  );
}
