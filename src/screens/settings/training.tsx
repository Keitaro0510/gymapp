// 設定のうち、メニューとレストの決め方: 目的・週の目標・レスト
import { useMemo, useState } from 'react';
import { repRange, restSecFor } from '../../coach/traits.ts';
import type { ExerciseKind, Goal } from '../../coach/types.ts';
import { BigNumber, Chip, Row, Section, Toggle, useAppState, useNow, useStore } from '../../react/index.ts';
import { settingsStore, updateSettings } from '../../settings.ts';
import { REST_CHOICES } from '../../timer-core.ts';
import { durationText } from '../exercise/pace-core.ts';
import { Duration } from '../exercise/pace.tsx';
import { PacePage } from './pace-page.tsx';
import { averageDays } from './summary.ts';

const GOALS: readonly { id: Goal; label: string }[] = [{ id: 'muscle', label: '筋肉を大きく' }, { id: 'strength', label: '重さを上げる' }, { id: 'tone', label: '引き締める' }];

/** 目的。大きな数字は、その目的でねらう回数（大きい種目） */
export function GoalSection() {
  const { goal, goalChosen } = useStore(settingsStore);
  const reps = (g: Goal, kind: ExerciseKind): string => { const { lo, hi } = repRange(g, kind, null); return `${lo}〜${hi}`; };
  return (
    <Section title="目的" note="次の重さと、レストの長さの決め方が変わります">
      <div className="relative grid grid-cols-3 border-b border-line" role="radiogroup" aria-label="目的">
        {GOALS.map(({ id, label }) => (
          <button key={id} type="button" role="radio" aria-checked={goal === id} className={`pt-1 pb-3.5 transition-[opacity,transform] ${goal === id ? '' : 'opacity-50'}`} onClick={() => updateSettings({ goal: id })}>
            <span className="num block text-[33px] whitespace-nowrap">{reps(id, 'compound').replace('〜', '–')}<small className="ml-0.5 text-13 font-light tracking-normal text-ice">回</small></span>
            <span className={`mt-2 block text-14 whitespace-nowrap ${goal === id ? 'font-semibold' : ''}`}>{label}</span>
          </button>
        ))}
        <i className="absolute bottom-[-1px] left-0 h-[2px] w-1/3 px-5 transition-transform duration-300 ease-out" style={{ transform: `translateX(${GOALS.findIndex(g => g.id === goal) * 100}%)` }}><i className="block h-full rounded-full bg-[#bfe0ff]" /></i>
      </div>
      <p className="mt-3 text-14 text-ice">大きい種目は{reps(goal, 'compound')}回、小さい種目は{reps(goal, 'isolation')}回、腕や腹は{reps(goal, 'small')}回をねらいます</p>
      {goal === 'muscle' && (
        <Row
          title="いつもの回数に合わせる" sub="ふだんの回数が幅の外なら、幅をずらします"
          value={<Toggle label="いつもの回数に合わせる" checked={!goalChosen} onChange={on => updateSettings(on ? { goalChosen: false } : { goal: 'muscle' })} />}
        />
      )}
    </Section>
  );
}

/** 週に何日やるか。押した数まで、水が入る */
export function WeekSection() {
  const { weeklyGoal } = useStore(settingsStore);
  const { workouts } = useAppState();
  const now = useNow();
  const average = useMemo(() => averageDays(workouts, now), [workouts, now]);
  return (
    <Section title="週の目標">
      <div className="-mt-1 flex h-[84px] items-center justify-between gap-4">
        <BigNumber value={weeklyGoal} unit="日" className="text-[84px]" />
        {average !== null && <p className="self-end text-right text-14 text-ice">最近の平均<br /><span className="num text-[30px] text-snow">{average}</span> 日</p>}
      </div>
      <div className="mt-3 grid grid-cols-7 justify-items-center" role="radiogroup" aria-label="週の目標の日数">
        {[1, 2, 3, 4, 5, 6, 7].map(n => (
          <button key={n} type="button" role="radio" aria-checked={n === weeklyGoal} aria-label={`週に${n}日`} className="relative grid size-11 place-items-center overflow-hidden rounded-full bg-[rgb(120_180_255/.14)]" onClick={() => updateSettings({ weeklyGoal: n })}>
            <i
              className="absolute inset-x-[-12%] top-[34%] h-full rounded-[50%_50%_0_0/14%_14%_0_0] bg-linear-to-b from-[#4a90f5] to-[#1c5cc8] transition-transform duration-500 ease-out"
              style={{ transform: n <= weeklyGoal ? `rotate(${n % 2 ? -4 : 4}deg)` : 'translateY(75%)', transitionDelay: `${(n - 1) * 30}ms` }}
            />
            <span className={`relative text-17 ${n <= weeklyGoal ? 'font-semibold' : 'text-mist'}`}>{n}</span>
          </button>
        ))}
      </div>
    </Section>
  );
}

/** レストの長さ。自動なら、目的と種目の大きさで変わる */
export function RestSection() {
  const { goal, restSec, restByExercise, stepByExercise } = useStore(settingsStore);
  const { exercises } = useAppState();
  const [open, setOpen] = useState(false);
  const own = exercises.filter(name => restByExercise[name] !== undefined || stepByExercise[name] !== undefined).length;
  const pick = (sec: number | null): void => updateSettings({ restSec: sec });
  return (
    <Section title="レスト" note="セットの間の休み。記録したら、自動で数え始めます">
      <div className="flex gap-8">
        {restSec === null
          ? <><Lasting sec={restSecFor(goal, 'compound')} label="大きい種目" /><Lasting sec={restSecFor(goal, 'small')} label="ほかの種目" /></>
          : <Lasting sec={restSec} label="どの種目も" />}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2" role="group" aria-label="レストの長さ">
        <Chip selected={restSec === null} onClick={() => pick(null)}>自動</Chip>
        {REST_CHOICES.map(sec => <Chip key={sec} selected={restSec === sec} className="px-1" onClick={() => pick(sec)}>{durationText(sec)}</Chip>)}
      </div>
      <div className="mt-2"><Row title="種目ごとに決める" sub="レストと、重さの刻み" value={own ? `${own}種目` : undefined} onClick={() => setOpen(true)} /></div>
      <PacePage open={open} onClose={() => setOpen(false)} />
    </Section>
  );
}

const Lasting = ({ sec, label }: { sec: number; label: string }) => (
  <p><Duration sec={sec} className="block text-[46px]" /><span className="mt-2 block text-13 text-mist">{label}</span></p>
);
