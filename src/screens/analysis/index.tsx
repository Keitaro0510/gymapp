// 分析の画面。伸び → 量 → 頻度 → 部位 → 全期間 の順に、下へ潜るほど深い青になる。
// どの場面も、大きな数字が1つ。グラフを指でなぞると、その数字が変わる
import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { goTab } from '../../navigation.ts';
import { Icon, Screen, useAppState, useNow } from '../../react/index.ts';
import { exercisesByFrequency } from '../../stats.ts';
import { exerciseSeries } from './data.ts';
import { Days } from './days.tsx';
import { Growth, Others, Picker } from './growth.tsx';
import { Muscles } from './muscles.tsx';
import { Nav } from './nav.tsx';
import { prefs } from './prefs.ts';
import { Total } from './total.tsx';
import { Volume } from './volume.tsx';
import './analysis.css';

export function AnalysisScreen() {
  const { workouts, partsByName, remoteReady, loadingRemote } = useAppState();
  const now = useNow();
  const names = useMemo(() => exercisesByFrequency(workouts), [workouts]);
  const [chosen, setChosen] = useState(prefs.exercise);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState(0); // 種目を選んだ回数
  const [rest, setRest] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  // 先に、いちばん上の場面だけを出す。下の場面は、そのすぐあとに作る（タブを押してすぐ画面が出るように）
  useEffect(() => { startTransition(() => setRest(true)); }, []);

  // 前に選んだ種目。記録がなくなっていたら、いちばんよくやる種目
  const name = names.some(n => n.name === chosen) ? chosen as string : names[0]?.name;
  const unit = useMemo(() => name ? exerciseSeries(workouts, name).unit : 'kg', [workouts, name]);
  const pick = (v: string): void => {
    setChosen(v); prefs.setExercise(v); setPicking(false); setPicked(n => n + 1);
  };
  // いちばん上へもどすのは、選んだ種目を描いてから。先に送り始めると、途中で中身の高さが変わり、Safari では少し下で止まる
  useEffect(() => {
    if (picked) top.current?.closest('.screen')?.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [picked]);

  if (!name) {
    return <Screen title="分析" className="an"><Nothing loading={!remoteReady && loadingRemote} /></Screen>;
  }
  return (
    <Screen className="an" title={<button type="button" className="an-title" onClick={() => setPicking(true)}>{name}の{unit === 'kg' ? '最高重量' : '最多回数'}<Icon name="down" size={18} /></button>}>
      <Nav />
      <div ref={top}>
        <Growth workouts={workouts} partsByName={partsByName} now={now} name={name} />
        {rest && <Others workouts={workouts} partsByName={partsByName} now={now} name={name} onPick={pick} />}
      </div>
      {rest && <Volume workouts={workouts} now={now} />}
      {rest && <Days workouts={workouts} now={now} />}
      {rest && <Muscles workouts={workouts} partsByName={partsByName} now={now} />}
      {rest && <Total workouts={workouts} now={now} onPick={pick} />}
      <Picker open={picking} onClose={() => setPicking(false)} workouts={workouts} now={now} name={name} onPick={pick} />
    </Screen>
  );
}

/** まだ記録がないとき。これから描かれる線を、うすく見せる */
function Nothing({ loading }: { loading: boolean }) {
  return (
    <div className="an-nothing">
      <svg viewBox="0 0 342 150" width="100%" height="150" aria-hidden="true"><path d="M4 138C40 134 52 118 84 116S132 104 156 92S206 84 232 60S292 34 338 12" /></svg>
      {loading ? <p>記録を読み込んでいます</p> : <>
        <h2>最初の記録から、線が始まります</h2>
        <p>重さと回数を記録すると、伸び・量・頻度・部位のかたよりが、ここに出ます</p>
        <button type="button" className="btn btn-go" onClick={() => goTab('log')}><Icon name="log" size={22} />記録する</button>
      </>}
    </div>
  );
}
