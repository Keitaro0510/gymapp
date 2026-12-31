// 種目ごとのレストと、重さの刻み。種目のページと、設定の「種目ごとに決める」が同じものを使う。
// 値は端末の設定（src/settings.ts）に、選んだらすぐ覚える。「自動」は、決めた値を消すこと
import { useMemo, useState } from 'react';
import { exerciseDays, kgText } from '../../coach/history.ts';
import { exerciseTraits, restSecFor } from '../../coach/traits.ts';
import type { ExerciseKind } from '../../coach/types.ts';
import { Chip, Dial, NumberPad, Sheet, toast, useAppState, useStore } from '../../react/index.ts';
import { restSecOf, settingsStore, updateSettings } from '../../settings.ts';
import { durationText, STEP_MAX, STEP_MIN, without } from './pace-core.ts';

export interface Pace {
  kind: ExerciseKind;
  /** いま使っている刻み（kg）と、自動のときの刻み */
  step: number; autoStep: number; ownStep: boolean;
  /** いま使っているレスト（秒）と、この種目で決めなかったときの長さ */
  rest: number; autoRest: number; ownRest: boolean;
  /** この種目で決めなかったときの、レストの決まり方（設定で全体の長さを決めていれば、自動ではない） */
  autoRestLabel: string;
}

/** その種目の、いまのレストと刻み */
export function usePace(ex: string): Pace {
  const { workouts, partsByName } = useAppState();
  const settings = useStore(settingsStore);
  const auto = useMemo(() => exerciseTraits(ex, partsByName.get(ex), exerciseDays(workouts, ex)), [ex, workouts, partsByName]);
  const step = settings.stepByExercise[ex];
  return {
    kind: auto.kind,
    step: step ?? auto.step, autoStep: auto.step, ownStep: step !== undefined,
    rest: restSecOf(ex, auto.kind, settings), autoRest: settings.restSec ?? restSecFor(settings.goal, auto.kind), ownRest: settings.restByExercise[ex] !== undefined,
    autoRestLabel: settings.restSec === null ? '自動' : '全体と同じ',
  };
}

const setRest = (ex: string, sec: number | null): void => {
  const { restByExercise } = settingsStore.get();
  updateSettings({ restByExercise: sec === null ? without(restByExercise, ex) : { ...restByExercise, [ex]: sec } });
};
const setStep = (ex: string, kg: number | null): void => {
  const { stepByExercise } = settingsStore.get();
  updateSettings({ stepByExercise: kg === null ? without(stepByExercise, ex) : { ...stepByExercise, [ex]: kg } });
};

const REST_PICKS = [60, 90, 120, 180, 300];
/** レストの長さを決めるシート */
export function RestSheet({ ex, open, onClose }: { ex: string; open: boolean; onClose(): void }) {
  const { rest, autoRest, ownRest, autoRestLabel } = usePace(ex);
  return (
    <Sheet open={open} onClose={onClose} title={<>レスト<span className="mt-0.5 block text-14 font-normal text-ice">{ex}</span></>}>
      <Dial label="レスト" unit="秒" value={rest} step={15} min={15} max={600} onChange={sec => setRest(ex, sec)} />
      <div className="mt-5 grid grid-cols-3 gap-2 pb-2">
        <Chip selected={!ownRest} className="px-1 leading-tight" onClick={() => setRest(ex, null)}>{autoRestLabel}<span className="block text-13 font-normal opacity-80">{durationText(autoRest)}</span></Chip>
        {REST_PICKS.map(sec => <Chip key={sec} selected={ownRest && rest === sec} className="px-1" onClick={() => setRest(ex, sec)}>{durationText(sec)}</Chip>)}
      </div>
    </Sheet>
  );
}

const STEP_PICKS = [1, 1.25, 2, 2.5, 5, 10];
/** 重さの刻みを決めるシート */
export function StepSheet({ ex, open, onClose }: { ex: string; open: boolean; onClose(): void }) {
  const { step, autoStep, ownStep } = usePace(ex);
  const [pad, setPad] = useState(false);
  const other = ownStep && !STEP_PICKS.includes(step);
  const done = (kg: number): void => {
    if (kg < STEP_MIN || kg > STEP_MAX) { toast(`刻みは ${STEP_MIN}〜${STEP_MAX}kg で決められます`); return; }
    setStep(ex, kg);
    setPad(false);
  };
  return (
    <Sheet open={open} onClose={onClose} title={<>重さの刻み<span className="mt-0.5 block text-14 font-normal text-ice">{ex}</span></>}>
      <p className="num text-center text-[84px]">{kgText(step)}<small className="ml-1 text-23 text-ice">kg</small></p>
      <p className="mt-1 text-center text-14 text-ice">± を1回押すと、この分だけ変わります</p>
      <div className="mt-5 grid grid-cols-4 gap-2 pb-2">
        <Chip selected={!ownStep} className="px-1 leading-tight" onClick={() => setStep(ex, null)}>自動<span className="block text-13 font-normal opacity-80">{kgText(autoStep)}kg</span></Chip>
        {STEP_PICKS.map(kg => <Chip key={kg} selected={ownStep && step === kg} className="px-1" onClick={() => setStep(ex, kg)}>{kg}kg</Chip>)}
        <Chip selected={other} className="px-1" onClick={() => setPad(true)}>ほか</Chip>
      </div>
      <NumberPad open={pad} title="重さの刻み" unit="kg" value={step} decimals onDone={done} onClose={() => setPad(false)} />
    </Sheet>
  );
}

/** 2分30秒 を、大きな細い数字と小さな字で */
export function Duration({ sec, className = '' }: { sec: number; className?: string }) {
  const m = Math.floor(sec / 60), s = sec % 60;
  const unit = 'mx-[.08em] text-[max(13px,.36em)] font-light tracking-normal text-ice';
  return <span className={`num whitespace-nowrap ${className}`}>{m > 0 && <>{m}<small className={unit}>分</small></>}{(s > 0 || !m) && <>{s}<small className={unit}>秒</small></>}</span>;
}
