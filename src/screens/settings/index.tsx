// 設定。上から、種目・目的・週の目標・レスト・記録しているときの動き・バックアップ・同期・このアプリ
import { useState } from 'react';
import { closeOverlay, installStore, openOverlay } from '../../navigation.ts';
import { Icon, Row, Section, SubPage, Toggle, useAppState, useStore } from '../../react/index.ts';
import { settingsStore, updateSettings } from '../../settings.ts';
import { PartMark } from '../exercise/part-mark.tsx';
import { BackupSection } from './backup-section.tsx';
import { CreditsSheet } from './credits.tsx';
import { GoalSection, RestSection, WeekSection } from './training.tsx';
import { SyncSection } from './sync-section.tsx';

export function SettingsPage() {
  const { sound, wakeLock } = useStore(settingsStore);
  const install = useStore(installStore);
  const [credits, setCredits] = useState(false);
  return (
    <SubPage title="設定" onClose={closeOverlay}>
      <ExercisesEntry />
      <GoalSection />
      <WeekSection />
      <RestSection />
      <Section title="記録しているとき">
        <Row title="レストの終わりに音を鳴らす" value={<Toggle label="レストの終わりに音を鳴らす" checked={sound} onChange={v => updateSettings({ sound: v })} />} />
        <Row title="画面を消さない" sub="記録の画面を出している間だけです" value={<Toggle label="画面を消さない" checked={wakeLock} onChange={v => updateSettings({ wakeLock: v })} />} />
      </Section>
      <BackupSection />
      <SyncSection />
      <Section title="このアプリ">
        {install && <Row title="ホーム画面に追加" sub="アイコンから、すぐ開けるようになります" onClick={install} />}
        <Row title="前の版を開く" sub="作り直す前の画面です。記録は同じものを使います" onClick={() => { location.href = './old/'; }} />
        <Row title="データの出典" sub="体の形のもとになったデータ" onClick={() => setCredits(true)} />
      </Section>
      <CreditsSheet open={credits} onClose={() => setCredits(false)} />
    </SubPage>
  );
}

/** 種目の管理への入口。種目の数と、効く部位の絵 */
function ExercisesEntry() {
  const { exerciseInfos } = useAppState();
  const muscles = [...new Set(exerciseInfos.flatMap(e => e.primary ?? []))].slice(0, 4);
  return (
    <button type="button" className="block w-full border-b border-line pb-5 text-left active:transform-none active:opacity-60" onClick={() => openOverlay({ kind: 'exercises' })}>
      <span className="block text-17 font-semibold">種目の管理</span>
      <span className="block text-13 text-mist">{exerciseInfos.length ? '足す・並べ替え・効く部位・やり方のメモ' : 'まず、よくやる種目を選びます'}</span>
      <span className="mt-3 flex items-center">
        <span className="num flex-1 text-[72px]">{exerciseInfos.length}<small className="ml-1 text-17 font-light tracking-normal text-ice">種目</small></span>
        {muscles.map((m, i) => <PartMark key={m} muscle={m} className={`size-13 ${i ? '-ml-4' : ''}`} />)}
        <span className="-mr-1 ml-2 text-ice opacity-70"><Icon name="next" size={20} /></span>
      </span>
    </button>
  );
}
