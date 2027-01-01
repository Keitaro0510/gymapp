// 体の部位を押したときのシート: 回復の目安・最近の量・その部位の種目
import { useMemo, useState } from 'react';
import { PART_LABEL } from '../../coach/parts.ts';
import { muscleRecovery } from '../../coach/recovery.ts';
import type { MuscleRecovery } from '../../coach/types.ts';
import { BAND_LABEL, hasTarget, weeklySets } from '../../coach/weekly-sets.ts';
import { MUSCLE_LABEL, type Muscle } from '../../muscles.ts';
import { closeOverlay, openOverlay } from '../../navigation.ts';
import { GhostButton, Icon, PrimaryButton, Row, Sheet, useAppState, Water } from '../../react/index.ts';
import { daysBetween, formatDaysAgo } from '../../stats.ts';
import './today.css';
import { bodyLoad, muscleExercises, setsText, sheetMenu, timeWord } from './view.ts';

const HOUR_MS = 3600e3;

/** 満ちたら、目安の時間を過ぎた、の水 */
function Tank({ r, now }: { r: MuscleRecovery; now: Date }) {
  const days = r.lastAt ? daysBetween(r.lastAt, now) : null;
  return (
    <div className="tank">
      <Water level={r.stage === 'none' ? 0 : r.stage === 'ready' ? 1 : .08 + r.progress * .8} />
      <p className="relative text-center">
        {days === null ? <span className="text-ice"><Icon name="log" size={30} /></span>
          : r.hoursLeft > 0 ? <><span className="block text-13 text-ice">あと</span><b className="num">{r.hoursLeft}</b><span className="block text-13">時間</span></>
          : <><b className="num">{days}</b><span className="block text-13">日前</span></>}
      </p>
    </div>
  );
}

function restText(r: MuscleRecovery, now: Date): [string, string] {
  const last = r.lastAt ? `最後に使ったのは、${r.lastAt.getMonth() + 1}月${r.lastAt.getDate()}日` : ''; // 何日前かは、水の中に出る
  const until = `目安は、${timeWord(new Date(now.getTime() + r.hoursLeft * HOUR_MS), now)}ごろ`;
  switch (r.stage) {
    case 'just': return ['使ったばかりです', until];
    case 'recovering': return ['回復中です', until];
    case 'ready': return ['目安の時間を過ぎました', last];
    case 'none': return ['まだ記録がありません', '記録すると、休めたかどうかの目安が出ます'];
  }
}

/** 直近7日のセット数の物差し。明るい所が目安の範囲（10〜20） */
const SCALE_MAX = 26, MARKS = [4, 10, 20];
function SetScale({ sets }: { sets: number }) {
  const at = (n: number) => `${Math.min(100, n / SCALE_MAX * 100)}%`;
  return (
    <div className="scale" aria-hidden="true">
      <i className="zone" style={{ left: at(10), width: at(10) }} />
      <i className="fill" style={{ width: at(sets) }} />
      <i className="dot" style={{ left: at(sets) }} />
      {MARKS.map(m => <span key={m} className="num" style={{ left: at(m) }}>{m}</span>)}
    </div>
  );
}

export function MuscleSheet({ muscle, onClose }: { muscle: Muscle; onClose(): void }) {
  const { workouts, partsByName, exerciseInfos } = useAppState();
  const [now] = useState(() => new Date());
  const rest = useMemo(() => muscleRecovery(workouts, partsByName, now).find(r => r.muscle === muscle) as MuscleRecovery, [workouts, partsByName, now, muscle]);
  const week = useMemo(() => weeklySets(workouts, partsByName, now).find(s => s.muscle === muscle), [workouts, partsByName, now, muscle]);
  const load = useMemo(() => bodyLoad(workouts, partsByName, 'week', now).rows.find(r => r.muscle === muscle), [workouts, partsByName, now, muscle]);
  const list = useMemo(() => muscleExercises(workouts, exerciseInfos, partsByName, muscle), [workouts, exerciseInfos, partsByName, muscle]);

  const menu = sheetMenu(muscle, list, partsByName), [stage, when] = restText(rest, now), sets = week?.sets ?? 0;
  const Button = rest.hoursLeft > 0 ? GhostButton : PrimaryButton;
  return (
    <Sheet open onClose={onClose} title={MUSCLE_LABEL[muscle]} footer={menu
      ? <Button onClick={() => { closeOverlay(); openOverlay({ kind: 'menu', ...menu }); }}>{PART_LABEL[menu.part]}でメニューを組む</Button>
      : <GhostButton onClick={() => openOverlay({ kind: 'exercises' })}>種目の一覧を開く</GhostButton>}>
      <div className="flex items-center gap-5">
        <Tank r={rest} now={now} />
        <div className="min-w-0">
          <p className="text-19 leading-snug font-semibold">{stage}</p>
          <p className="mt-1 text-14 text-ice">{when}</p>
          {rest.hoursLeft > 0 && rest.lastAt && <p className="text-14 text-ice">最後に使ったのは、{formatDaysAgo(daysBetween(rest.lastAt, now))}</p>}
        </div>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-4">
        <p className="text-14 text-ice">今週の負荷<span className="muscle-fact"><b className="num">{load ? load.percent ?? setsText(load.sets) : 0}</b>{load?.percent === null ? 'セット' : '%'}</span></p>
        <p className="text-14 text-ice">直近7日<span className="muscle-fact"><b className="num">{setsText(sets)}</b>セット</span></p>
      </div>
      {hasTarget(muscle) ? <>
        <SetScale sets={sets} />
        <p className="flex justify-between gap-3 text-13 text-mist"><span className="text-ice">{week && sets > 0 ? BAND_LABEL[week.band] : ''}</span><span>伸ばす目安は、週10〜20セット</span></p>
      </> : <p className="mt-3 text-13 text-mist">この部位には、週のセット数の<span className="whitespace-nowrap">決まった目安がありません</span></p>}
      <h3 className="mt-7 text-15 font-semibold">この部位の種目</h3>
      {list.length === 0 && <p className="py-3 text-14 text-ice">この部位の種目は、まだありません。</p>}
      {list.map(({ id, name, main, last }) => (
        <Row
          key={id} title={name} onClick={() => openOverlay({ kind: 'exercise', id })}
          sub={`${main ? '' : '補助　'}${last ? `${formatDaysAgo(daysBetween(last.date, now))}　${last.working.map(s => s.reps).join('・') || '0'}回` : 'まだ記録がありません'}`}
          value={last && (last.topKg > 0 ? <><span className="num text-[24px] text-snow">{last.topKg}</span> kg</> : '自重')}
        />
      ))}
    </Sheet>
  );
}
