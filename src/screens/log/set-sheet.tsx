// 記録したセットを直す・消す。変えたことは、すぐに反映する（閉じ方を気にしなくてよいように）
import { useEffect, useRef, useState } from 'react';
import { exerciseDays } from '../../coach/history.ts';
import { exerciseTraits } from '../../coach/traits.ts';
import { Chip, Dial, GhostButton, NumberPad, PrimaryButton, Sheet, TextArea, toast, useAppState, useStore } from '../../react/index.ts';
import { draftStore, removeSet, updateSet, type DraftSet } from '../../session.ts';
import { settingsStore } from '../../settings.ts';
import { KG_MAX, REPS_MAX } from './entry.ts';
import { rpeText } from './log-core.ts';

/** 1〜10 を 0.5 刻みで（今までの版と同じ） */
const RPES = Array.from({ length: 19 }, (_, i) => 1 + i / 2);

export function SetSheet({ id, onClose }: { id: string | null; onClose(): void }) {
  const { sets } = useStore(draftStore);
  const set = sets.find(s => s.id === id);
  const n = set ? sets.filter(s => s.ex === set.ex).indexOf(set) + 1 : 0;
  const remove = (): void => {
    const undo = set && removeSet(set.id);
    if (undo) toast(`${set.ex}の${n}セット目を消しました`, { label: '元にもどす', onClick: undo });
    onClose();
  };
  return (
    <Sheet
      open={set !== undefined} onClose={onClose} className="log-edit"
      title={<>{n}セット目<small>{set?.ex}</small></>}
      footer={<div className="log-pair wide h-[62px]"><GhostButton danger icon="trash" onClick={remove}>消す</GhostButton><PrimaryButton onClick={onClose}>決定</PrimaryButton></div>}
    >{set && <SetForm key={set.id} set={set} />}</Sheet>
  );
}

function SetForm({ set }: { set: DraftSet }) {
  const { workouts, partsByName } = useAppState();
  const { stepByExercise } = useStore(settingsStore);
  const [pad, setPad] = useState<'kg' | 'reps' | null>(null);
  const change = (patch: Parameters<typeof updateSet>[1]): void => {
    try { updateSet(set.id, patch); } catch { toast('重さと回数を、もう一度確かめてください'); }
  };
  const [days] = useState(() => exerciseDays(workouts, set.ex));
  const { step } = exerciseTraits(set.ex, partsByName.get(set.ex), days, stepByExercise[set.ex]);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { // 選んでいるもの（なければ 8）を、まん中に
    const el = strip.current, chip = el?.querySelector<HTMLElement>(`[data-rpe="${set.rpe ?? 8}"]`);
    if (el && chip) el.scrollLeft = chip.offsetLeft - (el.clientWidth - chip.offsetWidth) / 2;
  }, []);
  return <>
    <Dial label="重さ" unit="kg" value={set.kg} step={step} min={0} max={KG_MAX} zeroText="自重" onChange={kg => change({ kg })} onTapNumber={() => setPad('kg')} />
    <Dial label="回数" unit="回" value={set.reps} step={1} min={1} max={REPS_MAX} onChange={reps => change({ reps })} onTapNumber={() => setPad('reps')} />
    <p className="log-label">きつさ（RPE）<span>{set.rpe === null ? '付けなくてもかまいません' : `${set.rpe}: ${rpeText(set.rpe)}`}</span></p>
    <div ref={strip} className="log-parts relative" data-scroll-x="" data-base-ui-swipe-ignore="x" role="group" aria-label="きつさ">
      {RPES.map(v => <Chip key={v} data-rpe={v} selected={set.rpe === v} aria-label={`きつさ ${v}、${rpeText(v)}`} onClick={() => change({ rpe: set.rpe === v ? null : v })}>{v}</Chip>)}
    </div>
    <div className="mt-3 pb-2"><TextArea label="メモ" rows={2} value={set.note} onChange={note => change({ note })} placeholder="例: 最後の1回は補助あり" /></div>
    <NumberPad open={pad !== null} title={pad === 'reps' ? '回数' : '重さ'} unit={pad === 'reps' ? '回' : 'kg'} value={pad === 'reps' ? set.reps : set.kg} decimals={pad === 'kg'} onClose={() => setPad(null)}
      onDone={v => { change(pad === 'reps' ? { reps: Math.max(1, v) } : { kg: v }); setPad(null); }} />
  </>;
}
