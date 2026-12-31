// 前のトレーニングの入力が、保存されずに残っているとき（最後のセットから3時間以上）に、どうするかを選んでもらう
import { useState } from 'react';
import { GhostButton, PrimaryButton, Sheet, useNow, useStore } from '../../react/index.ts';
import { draftStore, finishInfo, isStaleDraft } from '../../session.ts';
import { createStore } from '../../store.ts';
import { discard, save } from './finish-sheet.tsx';
import { dateText, minutesText, totals, whenText } from './log-core.ts';

/** 「続ける」を選んだ入力（最後のセットの id）。タブを行き来しても、聞き直さない */
const keptStore = createStore<string | null>(null);

export function StaleSheet() {
  const draft = useStore(draftStore), kept = useStore(keptStore);
  const now = useNow(60_000); // アプリに戻ってきたときも確かめる
  const [failed, setFailed] = useState(false);
  const last = draft.sets.at(-1);
  const open = last !== undefined && last.id !== kept && isStaleDraft(draft, now.getTime());
  const keep = (): void => { if (last) keptStore.set(last.id); };
  const { at, durationSec } = finishInfo(draft, now.getTime()), sum = totals(draft.sets);
  return (
    <Sheet open={open} onClose={keep} title="保存していない記録があります">
      <p className="text-16">{whenText(at, now)}の {[`${sum.exercises.length}種目・${sum.sets}セット`, minutesText(durationSec)].filter(Boolean).join('・')}</p>
      <p className="mt-1 text-14 text-ice">{sum.exercises.map(e => e.ex).join('、')}</p>
      {failed && <p role="alert" className="mt-3 text-14 text-warn">まだ保存できませんでした。入力は、この端末に残っています</p>}
      <div className="mt-5 flex flex-col gap-3">
        <PrimaryButton onClick={() => { if (draftStore.get().sets.length) setFailed(!save()); }}><span><span className="inline-block">{dateText(at)} の記録として保存して、</span><span className="inline-block">新しく始める</span></span></PrimaryButton>
        <GhostButton onClick={keep}>この続きを記録する</GhostButton>
        <button type="button" className="h-12 text-16 text-warn" onClick={() => { void discard(); }}>捨てる</button>
      </div>
    </Sheet>
  );
}
