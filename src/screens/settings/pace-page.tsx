// 種目ごとのレストと重さの刻みを、一覧で見て変える
import { useState } from 'react';
import { kgText } from '../../coach/history.ts';
import { Empty, SubPage, useAppState } from '../../react/index.ts';
import { durationText } from '../exercise/pace-core.ts';
import { RestSheet, StepSheet, usePace } from '../exercise/pace.tsx';

export function PacePage({ open, onClose }: { open: boolean; onClose(): void }) {
  const { exerciseInfos } = useAppState();
  const [ex, setEx] = useState(''); // 閉じる動きの間も、種目の名前を残す
  const [sheet, setSheet] = useState<'rest' | 'step' | null>(null);
  const show = (name: string, kind: 'rest' | 'step'): void => { setEx(name); setSheet(kind); };
  return (
    <SubPage title="種目ごとの刻みとレスト" open={open} onClose={onClose}>
      {exerciseInfos.length === 0
        ? <Empty title="種目がまだありません" body="種目を足すと、ここで1つずつ決められます" />
        : <>
          <p className="text-14 text-ice">数字を押すと変えられます。明るい数字は、自分で決めた値です</p>
          <div className="mt-4 flex justify-end text-13 text-mist"><span className="w-[72px] text-center">刻み</span><span className="w-[92px] text-center">レスト</span></div>
          <ul>{exerciseInfos.map(e => <PaceRow key={e.id} ex={e.name} onPick={kind => show(e.name, kind)} />)}</ul>
        </>}
      <StepSheet ex={ex} open={sheet === 'step'} onClose={() => setSheet(null)} />
      <RestSheet ex={ex} open={sheet === 'rest'} onClose={() => setSheet(null)} />
    </SubPage>
  );
}

function PaceRow({ ex, onPick }: { ex: string; onPick(kind: 'rest' | 'step'): void }) {
  const { step, ownStep, rest, ownRest, autoRestLabel } = usePace(ex);
  const tone = (own: boolean): string => (own ? 'font-semibold text-snow' : 'text-mist');
  return (
    <li className="row gap-0 py-1">
      <span className="row-title min-w-0 flex-1 pr-2 text-15">{ex}</span>
      <button type="button" className={`h-11 w-[72px] text-15 ${tone(ownStep)}`} aria-label={`${ex}の刻み ${kgText(step)}kg${ownStep ? '' : '（自動）'}`} onClick={() => onPick('step')}>{kgText(step)}kg</button>
      <button type="button" className={`h-11 w-[92px] text-15 ${tone(ownRest)}`} aria-label={`${ex}のレスト ${durationText(rest)}${ownRest ? '' : `（${autoRestLabel}）`}`} onClick={() => onPick('rest')}>{durationText(rest)}</button>
    </li>
  );
}
