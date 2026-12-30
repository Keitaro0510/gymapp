// 今日の画面。開いた瞬間に、鍛えた部位が灯った体と、コーチのひとことが見える。下に、週の目標・週の講評・部位ごとの負荷が続く
import { useEffect, useMemo, useState } from 'react';
import { dayKey } from '../../clock.ts';
import { coachMessage } from '../../coach/message.ts';
import { plateauReport } from '../../coach/plateau.ts';
import { muscleRecovery, recoveryLevels } from '../../coach/recovery.ts';
import { goTab, openOverlay } from '../../navigation.ts';
import { GhostButton, PrimaryButton, Screen, useAppState, useNow, useStore } from '../../react/index.ts';
import { settingsStore } from '../../settings.ts';
import { choiceStore, savedRange } from './choice.ts';
import { Hero, type BodyLook } from './hero.tsx';
import './today.css';
import { bodyLoad, facing, firstRange, loadLabels, recoveryLabels, recoveryRows } from './view.ts';

const TITLE = { day: '今日の負荷', week: '今週の負荷', recovery: '回復の目安' };

/** 起動して最初の1回だけ、暗い体に部位が灯る */
let opened = false;
function useLit(): boolean {
  const [lit, setLit] = useState(opened);
  useEffect(() => {
    if (lit) return;
    const t = setTimeout(() => { opened = true; setLit(true); }, 320);
    return () => clearTimeout(t);
  }, [lit]);
  return lit;
}

export function TodayScreen() {
  const { workouts, partsByName, exerciseInfos } = useAppState();
  const { weeklyGoal } = useStore(settingsStore);
  const today = useNow(), now = useNow(10 * 60_000), lit = useLit();

  const recovery = useMemo(() => muscleRecovery(workouts, partsByName, now), [workouts, partsByName, now]);
  const plateaus = useMemo(() => plateauReport(workouts, today, partsByName), [workouts, partsByName, today]);
  const message = useMemo(() => coachMessage({ workouts, partsByName, recovery, plateaus, weeklyGoal, now, exercises: exerciseInfos }), [workouts, partsByName, recovery, plateaus, weeklyGoal, now, exerciseInfos]);

  const day = useMemo(() => bodyLoad(workouts, partsByName, 'day', today), [workouts, partsByName, today]);
  const week = useMemo(() => bodyLoad(workouts, partsByName, 'week', today), [workouts, partsByName, today]);
  const rest = useMemo(() => recoveryRows(recovery, now), [recovery, now]);
  const choice = useStore(choiceStore), mine = choice.day === dayKey(today) ? choice : null;
  const range = mine?.range ?? firstRange(savedRange(), { day: day.rows.length > 0, week: week.rows.length > 0, any: rest.some(r => r.days !== null) });
  const load = range === 'week' ? week : day;

  const look = useMemo((): BodyLook => {
    const labels = range === 'recovery' ? recoveryLabels(rest) : loadLabels(load);
    return { range, side: mine?.side ?? facing(labels), levels: lit ? range === 'recovery' ? recoveryLevels(rest) : load.levels : {}, labels: lit ? labels : [] };
  }, [range, rest, load, lit, mine?.side]);

  return (
    <Screen className="today" title={TITLE[range]} sub={today.toLocaleDateString('ja-JP', { month: 'long', day: 'numeric', weekday: 'long' }).replace('曜日', '曜').replace('日', '日 ')}>
      <Hero look={look} eyebrow={message.eyebrow} headline={message.headline}>
        {message.part
          ? <PrimaryButton onClick={() => openOverlay({ kind: 'menu' })}>メニューを組む</PrimaryButton>
          : <GhostButton onClick={() => goTab('log')}>記録をはじめる</GhostButton>}
      </Hero>
      <div className="today-more"><div className="h-[600px]" /></div>
    </Screen>
  );
}
