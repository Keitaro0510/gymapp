// 今日の画面。開いた瞬間に、鍛えた部位が灯った体と、コーチのひとことが見える。下に、週の目標・週の講評・部位ごとの負荷が続く
import { useEffect, useMemo, useState } from 'react';
import type { Flash } from '../../avatar/avatar-view.tsx';
import { dayKey } from '../../clock.ts';
import { coachMessage } from '../../coach/message.ts';
import { muscleRecovery, recoveryLevels } from '../../coach/recovery.ts';
import { bannerStore } from '../../navigation.ts';
import { Screen, useAppState, useNow, useStore } from '../../react/index.ts';
import { draftStore, loadDraft } from '../../session.ts';
import { settingsStore } from '../../settings.ts';
import type { StoredWorkout } from '../../types.ts';
import { choiceStore, savedRange } from './choice.ts';
import { MainButton, wordsOf, type Situation } from './coach.tsx';
import { Hero, type BodyLook } from './hero.tsx';
import { PartsList } from './parts-list.tsx';
import { plateausAt } from './plateaus.ts';
import './today.css';
import { bodyLoad, type BodyLoad, facing, firstRange, loadLabels, recoveryLabels, recoveryRows } from './view.ts';
import { WeekGoal, WeekReview, YearEntry } from './week.tsx';

const TITLE = { day: '今日の負荷', week: '今週の負荷', recovery: '回復の目安' };
const dateText = (d: Date): string => `${d.getMonth() + 1}月${d.getDate()}日 ${'日月火水木金土'.charAt(d.getDay())}曜`;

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

const JUST_MS = 10 * 60_000;
let cheered = '';
/** 記録を終えて、はじめてこの画面に来たとき、鍛えた部位を1回だけ強く光らせる */
function useCheer(latest: StoredWorkout | undefined, day: BodyLoad): Flash | null {
  const [flash, setFlash] = useState<Flash | null>(null);
  useEffect(() => {
    const ago = latest ? Date.now() - new Date(latest.date).getTime() : Infinity;
    if (!latest || cheered === latest.id || ago < 0 || ago > JUST_MS || !day.rows.length) return;
    const t = setTimeout(() => {
      cheered = latest.id;
      setFlash({ muscles: day.rows.filter(r => r.level >= .4).map(r => r.muscle), key: Date.now() });
    }, 700);
    return () => clearTimeout(t);
  }, [latest, day]);
  return flash;
}

export function TodayScreen() {
  const { workouts, partsByName, exerciseInfos, server } = useAppState();
  const banner = useStore(bannerStore), draft = useStore(draftStore);
  const { weeklyGoal } = useStore(settingsStore);
  const today = useNow(), now = useNow(10 * 60_000), lit = useLit();

  const recovery = useMemo(() => muscleRecovery(workouts, partsByName, now), [workouts, partsByName, now]);
  const plateaus = useMemo(() => plateausAt(workouts, today, partsByName), [workouts, partsByName, today]);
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

  const flash = useCheer(workouts[0], day);

  // 入力中の記録は、起動のときにも読む（何度呼んでも、同じ人なら1回しか読まない）
  useEffect(loadDraft, []);
  const situation: Situation = !server ? banner ? 'unread' : 'loading'
    : !workouts.length ? 'empty'
    : message.part || exerciseInfos.some(e => partsByName.get(e.name)?.primary) ? 'ready' : 'no-parts';
  const words = wordsOf(message, situation, draft, now);
  // 題の下。体の頭にかからない短さで
  const sub = range === 'recovery' ? '明るいほど休めた部位' : workouts.length && !load.rows.length ? `${range === 'week' ? '今週' : '今日'}は、まだ記録なし` : dateText(today);

  return (
    <Screen className="today" title={TITLE[range]} sub={sub}>
      <Hero look={look} flash={flash} {...words}><MainButton situation={situation} quiet={!message.part} /></Hero>
      <div className="today-more">
        <YearEntry />
        <WeekGoal goal={weeklyGoal} />
        <WeekReview goal={weeklyGoal} plateaus={plateaus} now={now} />
        <PartsList range={range} load={load} rest={rest} />
      </div>
    </Screen>
  );
}
