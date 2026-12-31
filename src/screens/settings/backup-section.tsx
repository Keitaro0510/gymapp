// バックアップの書き出しと読み込み。ファイルの形は src/backup.ts（前の版と同じ）、取り込みは src/importing.ts
import { useRef, useState, type ChangeEvent } from 'react';
import { buildBackup, parseBackup } from '../../backup.ts';
import { downloadJson } from '../../download.ts';
import { importIntoDb } from '../../importing.ts';
import { confirmDialog, GhostButton, Section, toast, useAppState } from '../../react/index.ts';
import { state } from '../../state.ts';
import { dateText } from '../exercise/recent.ts';
import { importPlan } from './summary.ts';

export function BackupSection() {
  const { workouts, exercises } = useAppState();
  const file = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<{ text: string; bad?: boolean } | null>(null);

  const save = (): void => {
    downloadJson('gym-backup', JSON.stringify(buildBackup(state.workouts, state.exercises, new Date()), null, 2));
    toast('バックアップを書き出しました');
  };
  const load = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const chosen = e.target.files?.[0];
    if (!chosen) return;
    setResult(null);
    try {
      const text = await chosen.text().catch(() => { throw new Error('ファイルを読み込めませんでした'); });
      setResult(await bringIn(text));
    } catch (error) {
      setResult({ text: error instanceof Error ? error.message : String(error), bad: true });
    } finally {
      if (file.current) file.current.value = ''; // 同じファイルを、もう一度選べるように
    }
  };

  return (
    <Section title="バックアップ" note="記録と種目を1つのファイルにします。読み込むと、足りない記録だけを足します">
      <p className="flex gap-8">
        <span className="num text-[46px]">{workouts.length}<small className="ml-1 text-17 font-light tracking-normal text-ice">回の記録</small></span>
        <span className="num text-[46px]">{exercises.length}<small className="ml-1 text-17 font-light tracking-normal text-ice">種目</small></span>
      </p>
      <div className="mt-4 flex gap-2">
        <GhostButton small icon="download" className="flex-1" onClick={save}>書き出す</GhostButton>
        <GhostButton small icon="upload" className="flex-1" onClick={() => file.current?.click()}>読み込む</GhostButton>
      </div>
      <input ref={file} type="file" accept="application/json,.json" hidden aria-label="バックアップのファイル" onChange={e => { void load(e); }} />
      {result && <p role="status" className={`mt-3 text-14 ${result.bad ? 'text-warn' : 'text-ice'}`}>{result.text}</p>}
    </Section>
  );
}

/** ファイルの中身を確かめ、足す数を見せてから取り込む。画面に残す結果の文を返す（やめたときは null） */
async function bringIn(text: string): Promise<{ text: string } | null> {
  const file = parseBackup(text);
  const plan = importPlan(state, file);
  if (!file.ok) return null; // importPlan が、理由を投げている
  if (!plan.workouts && !plan.exercises) return { text: 'このファイルの記録は、もうすべて入っています' };
  const added = [plan.workouts && `${plan.workouts}回の記録`, plan.exercises && `${plan.exercises}種目`].filter(Boolean).join('と、');
  const span = plan.from && plan.to ? `${dateText(plan.from, new Date())}から ${dateText(plan.to, new Date())}までの記録です。` : '';
  const ok = await confirmDialog({ title: `${added}を足しますか`, body: `${span}今ある記録は、そのまま残ります。`, ok: '足す' });
  if (!ok) return null;
  const count = importIntoDb(file.workouts, file.exercises);
  return count === null ? null : { text: `${added}を足しました` }; // 保存できなかったときの知らせは、sync.ts が出す
}
