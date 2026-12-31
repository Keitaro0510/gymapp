// 終える: 今日の合計を見て、保存する。捨てるのは、確かめてから
import { useMemo } from 'react';
import { AvatarStill } from '../../avatar/avatar-still.tsx';
import { partOf, PART_LABEL } from '../../coach/parts.ts';
import type { Muscle } from '../../muscles.ts';
import { goTab } from '../../navigation.ts';
import { BigNumber, confirmDialog, GhostButton, Icon, PrimaryButton, Sheet, toast, useAppState, useNow, useStore } from '../../react/index.ts';
import { discardDraft, draftStore, finishInfo, finishWorkout } from '../../session.ts';
import { isOutboxSaved } from '../../sync.ts';
import { bodyLevels, bodySide, dayText, gains, minutesText, setText, totals } from './log-core.ts';

/** 保存する。保存できたら true。できなければ、入力はそのまま残る（理由は、上の知らせに出る） */
export function save(): boolean {
  if (!finishWorkout()) return false;
  // 端末にも書けなかったときは、上の知らせが出ている（「保存しました」とは言わない）
  if (isOutboxSaved()) toast(navigator.onLine ? '保存しました' : 'この端末に保存しました。つながったら送ります', { label: '体を見る', onClick: () => goTab('today') });
  return true;
}

/** 確かめてから捨てる。「元にもどす」ですぐ戻せる */
export async function discard(): Promise<boolean> {
  const { sets } = draftStore.get();
  if (!await confirmDialog({ title: 'この記録を捨てますか？', body: `入力した${sets.length}セットを、保存せずに消します。`, ok: '捨てる', danger: true })) return false;
  const undo = discardDraft();
  toast('記録を捨てました', { label: '元にもどす', onClick: undo });
  return true;
}

export function FinishSheet({ open, onClose, onEdit }: { open: boolean; onClose(): void; onEdit(id: string): void }) {
  const draft = useStore(draftStore);
  const { workouts, partsByName } = useAppState();
  const now = useNow(open ? 15_000 : undefined);
  const { sets } = draft;
  const sum = useMemo(() => totals(sets), [sets]);
  const best = useMemo(() => gains(workouts, sets), [workouts, sets]);
  const levels = useMemo(() => bodyLevels(workouts, partsByName, sets, now), [workouts, partsByName, sets, now]);
  const parts = [...new Set((Object.entries(levels) as [Muscle, number][]).filter(([, v]) => v >= .5).sort((a, b) => b[1] - a[1]).map(([m]) => PART_LABEL[partOf(m)]))];
  const time = minutesText(finishInfo(draft, now.getTime()).durationSec);
  return (
    <Sheet open={open && sets.length > 0} onClose={onClose} title="今日の記録" className="log-tall" footer={<PrimaryButton onClick={() => { if (save()) onClose(); }}>保存する</PrimaryButton>}>
      <p className="text-14 text-ice">{dayText(now)}</p>
      <div className="log-sum">
        <AvatarStill levels={levels} side={bodySide(levels)} className="log-sum-body" />
        <div className="min-w-0 flex-1">
          {sum.volume > 0
            ? <><p className="text-14 text-ice">重さ×回数の合計</p><BigNumber value={sum.volume} unit="kg" className={`log-sum-big ${sum.volume >= 10_000 ? 'long' : ''}`} /></>
            : <><p className="text-14 text-ice">回数の合計</p><BigNumber value={sum.reps} unit="回" className="log-sum-big" /></>}
          <dl className="log-sum-list">
            <div><dt>時間</dt><dd>{time ?? '—'}</dd></div>
            <div><dt>セット</dt><dd>{sum.sets}セット・{sum.exercises.length}種目</dd></div>
            {parts.length > 0 && <div><dt>部位</dt><dd>{parts.join('・')}</dd></div>}
          </dl>
        </div>
      </div>
      {best.length > 0 && <section className="log-best">
        <h2><Icon name="trophy" size={20} />自己ベスト</h2>
        {best.map(b => <p key={b.ex}><b>{b.ex}</b><span>{b.text}</span></p>)}
      </section>}
      {sum.exercises.map(e => (
        <section key={e.ex} className="log-done">
          <h2>{e.ex}</h2>
          <div>{e.sets.map(s => <button key={s.id} type="button" className="num" aria-label={`${setText(s)}回。押すと直せます`} onClick={() => onEdit(s.id)}>{setText(s)}</button>)}</div>
        </section>
      ))}
      <GhostButton small danger icon="trash" className="my-6" onClick={() => { void discard().then(ok => { if (ok) onClose(); }); }}>この記録を捨てる</GhostButton>
    </Sheet>
  );
}
