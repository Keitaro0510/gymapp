// 部位ごとの負荷（回復のときは、休めた目安）の一覧。押すと部位のシートが開く。体を押すのと同じ所へ行ける
import type { ReactNode } from 'react';
import { MUSCLES, MUSCLE_LABEL, type Muscle } from '../../muscles.ts';
import { openOverlay } from '../../navigation.ts';
import { useAppState } from '../../react/index.ts';
import { setsText, type BodyLoad, type BodyRange, type RecoveryRow } from './view.ts';

const show = (muscle: Muscle) => openOverlay({ kind: 'muscle', muscle });

function Bar({ muscle, value, unit, level, cool }: { muscle: Muscle; value: ReactNode; unit: string; level: number; cool?: boolean }) {
  return (
    <button type="button" className={`part-row ${cool ? 'cool' : ''}`} onClick={() => show(muscle)}>
      <span className="text-16">{MUSCLE_LABEL[muscle]}</span>
      <span className="text-right text-13 text-ice"><b className="num mr-0.5 text-[30px] text-snow">{value}</b>{unit}</span>
      <i><i style={{ transform: `scaleX(${level})` }} /></i>
    </button>
  );
}

function Others({ title, muscles }: { title: string; muscles: readonly Muscle[] }) {
  if (!muscles.length) return null;
  return <>
    <h3 className="mt-6 mb-2 text-14 text-mist">{title}</h3>
    <div className="flex flex-wrap gap-2">{muscles.map(m => <button key={m} type="button" className="part-chip" onClick={() => show(m)}>{MUSCLE_LABEL[m]}</button>)}</div>
  </>;
}

/** 部位が未設定で、数えていない種目。直せる所（種目の画面）への入口にする */
function Unset({ names }: { names: readonly string[] }) {
  const { exerciseInfos } = useAppState();
  if (!names.length) return null;
  const known = exerciseInfos.filter(e => names.includes(e.name)), only = known.length === 1 ? known[0] : undefined;
  return (
    <div className="mt-6 text-14 text-ice">
      <p>部位が決まっていないので、数えていない種目: {names.join('・')}</p>
      {known.length > 0 && <button type="button" className="link" onClick={() => openOverlay(only ? { kind: 'exercise', id: only.id } : { kind: 'exercises' })}>部位を決める</button>}
    </div>
  );
}

export function PartsList({ range, load, rest }: { range: BodyRange; load: BodyLoad; rest: readonly RecoveryRow[] }) {
  if (range === 'recovery') {
    const busy = rest.filter(r => r.hoursLeft > 0), free = rest.filter(r => r.hoursLeft === 0);
    return (
      <section className="mt-12">
        <h2 className="text-17 font-semibold">部位ごとの回復</h2>
        <p className="text-13 text-mist">最後に使ってからの時間で見た、目安です</p>
        <div className="mt-2">{busy.map(r => <Bar key={r.muscle} cool muscle={r.muscle} value={r.hoursLeft} unit="時間" level={r.progress} />)}</div>
        <Others title={busy.length ? '目安の時間を過ぎた部位' : 'どの部位も、目安の時間を過ぎています'} muscles={free.filter(r => r.days !== null).map(r => r.muscle)} />
        <Others title="まだ記録のない部位" muscles={free.filter(r => r.days === null).map(r => r.muscle)} />
      </section>
    );
  }
  const unit = range === 'week' ? '今週' : '今日', used = new Set(load.rows.map(r => r.muscle));
  return (
    <section className="mt-12">
      <h2 className="text-17 font-semibold">{unit}、使った部位</h2>
      {load.rows.length > 0 && <p className="text-13 text-mist">重さ×回数の量。いちばん多い部位を100%、補助の部位は半分で数えます</p>}
      {load.rows.length === 0 && <p className="mt-2 text-15 text-ice">{load.hasWorkout ? `${unit}の記録は、部位が決まっていない種目だけです。` : `${unit}は、まだ記録がありません。記録すると、使った部位が光ります。`}</p>}
      <div className="mt-2">
        {load.rows.map(r => <Bar key={r.muscle} muscle={r.muscle} value={r.percent ?? setsText(r.sets)} unit={r.percent === null ? 'セット' : '%'} level={r.percent === null ? 0 : r.percent / 100} />)}
      </div>
      <Unset names={load.unset} />
      <Others title={load.rows.length ? 'ほかの部位' : '部位から見る'} muscles={MUSCLES.map(m => m.id).filter(m => !used.has(m))} />
    </section>
  );
}
