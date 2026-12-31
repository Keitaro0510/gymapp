// 今日のメニュー: どこまで進んだか。押した種目に移る。順番は自由（予定にない種目も足せる）
import { GhostButton, Icon, IconButton, Sheet, toast, useStore } from '../../react/index.ts';
import { draftStore, removePlanItem, selectExercise, setPlan } from '../../session.ts';
import { itemText, stepsOf, totals } from './log-core.ts';

export function PlanSheet({ open, onClose, onPick }: { open: boolean; onClose(): void; onPick(): void }) {
  const draft = useStore(draftStore);
  const steps = stepsOf(draft);
  const extra = totals(draft.sets).exercises.filter(e => !draft.plan.some(i => i.ex === e.ex));
  const go = (ex: string): void => { selectExercise(ex); onClose(); };
  /** 外す・やめるの前の形にもどす（その間に記録したセットは、そのまま） */
  const undo = { label: '元にもどす', onClick: () => { setPlan(draft.plan); selectExercise(draft.ex); } };
  const drop = (ex: string): void => { removePlanItem(ex); toast(`${ex}をメニューから外しました`, undo); };
  const quit = (): void => { setPlan([]); onClose(); toast('メニューをやめました。記録したセットは残っています', undo); };
  return (
    <Sheet open={open} onClose={onClose} title="今日のメニュー" footer={<GhostButton icon="plus" onClick={onPick}>ほかの種目をやる</GhostButton>}>
      {steps.map(({ item, done, full }) => (
        <div key={item.ex} className="log-plan" data-full={full || undefined}>
          <button type="button" className="row" aria-current={item.ex === draft.ex || undefined} onClick={() => go(item.ex)}>
            <span className="min-w-0 flex-1"><span className="row-title block">{item.ex}</span><span className="row-sub block">{itemText(item)}{item.ex === draft.ex && '・いまここ'}</span></span>
            <span className="log-plan-count">{full ? <Icon name="check" size={22} /> : null}<span className="num">{done}<small> / {item.sets}</small></span></span>
          </button>
          {done === 0 && <IconButton name="close" size={20} label={`${item.ex}をメニューから外す`} onClick={() => drop(item.ex)} />}
        </div>
      ))}
      {extra.map(e => (
        <div key={e.ex} className="log-plan">
          <button type="button" className="row" aria-current={e.ex === draft.ex || undefined} onClick={() => go(e.ex)}>
            <span className="min-w-0 flex-1"><span className="row-title block">{e.ex}</span><span className="row-sub block">メニューの外{e.ex === draft.ex && '・いまここ'}</span></span>
            <span className="log-plan-count"><span className="num">{e.sets.length}<small>セット</small></span></span>
          </button>
        </div>
      ))}
      <button type="button" className="my-2 text-15 text-ice underline underline-offset-4" onClick={quit}>メニューをやめて、自由に記録する</button>
    </Sheet>
  );
}
