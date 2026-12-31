// 種目の管理: 一覧・足す・並べ替え・消す。行を押すと、種目のページ
import { useEffect, useState } from 'react';
import type { ExerciseInfo } from '../../gym-rows.ts';
import { describeParts } from '../../muscles.ts';
import { closeOverlay, openOverlay } from '../../navigation.ts';
import { Empty, Icon, IconButton, SubPage, useAppState } from '../../react/index.ts';
import { state } from '../../state.ts';
import { commit } from '../../sync.ts';
import { AddSheet } from './add-sheet.tsx';
import './exercise.css';
import { reorderChanges } from './order.ts';
import { PartMark } from './part-mark.tsx';
import { askRemove } from './remove.ts';
import { useReorder } from './use-reorder.ts';

export function ExercisesPage() {
  const { exerciseInfos } = useAppState();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [fresh, setFresh] = useState<readonly string[]>([]);
  const [said, setSaid] = useState('');
  const edit = editing && exerciseInfos.length > 0;
  const { list, grip, step } = useReorder(exerciseInfos.map(e => e.id), edit, ids => { commit(rows => reorderChanges(rows, ids)); });
  const unset = exerciseInfos.filter(e => !e.primary).length;

  // 足した種目が見えるように、そこまで動かす
  useEffect(() => {
    const first = fresh[0];
    if (first) list.current?.querySelector(`[data-id="${CSS.escape(first)}"]`)?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [fresh, list]);
  const added = (names: string[]): void => setFresh(state.exerciseInfos.filter(e => names.includes(e.name)).map(e => e.id));
  const move = (e: ExerciseInfo, dir: 1 | -1): void => {
    step(e.id, dir);
    setSaid(`${e.name}、${state.exerciseInfos.findIndex(x => x.id === e.id) + 1}番目`);
  };

  return (
    <SubPage
      title="種目の管理" onClose={closeOverlay}
      right={exerciseInfos.length > 0 && <button type="button" className={`px-3 text-16 whitespace-nowrap ${edit ? 'font-semibold text-snow' : 'text-ice'}`} onClick={() => { setEditing(!edit); setFresh([]); }}>{edit ? '完了' : '編集'}</button>}
    >
      {exerciseInfos.length === 0
        ? <Empty title="種目がまだありません" body="よくやる種目を選ぶだけで始められます。効く部位も一緒に入ります" action={{ label: '種目を足す', onClick: () => setAdding(true) }} />
        : <>
          <button type="button" className="row gap-3.5" onClick={() => setAdding(true)}>
            <span className="grid size-12 flex-none place-items-center rounded-full border border-rim bg-well text-ice"><Icon name="plus" size={24} /></span>
            <span className="row-title flex-1">種目を足す</span>
            <span className="row-value num text-[26px]">{exerciseInfos.length}<small className="ml-0.5 text-13 font-light tracking-normal">種目</small></span>
          </button>
          {unset > 0 && <p className="border-b border-line py-3 text-14 text-ice">部位がまだの種目が{unset}つあります。選ぶと、体の負荷に数えます</p>}
          <ul ref={list} className="sort-list">
            {exerciseInfos.map((e, i) => (
              <li key={e.id} data-id={e.id} data-fresh={fresh.includes(e.id) || undefined} className={i ? 'border-t border-line' : ''}>
                {edit
                  ? <div className="row gap-3.5 border-b-0">
                    <IconButton name="trash" label={`${e.name}を消す`} size={22} className="pop-in size-12 flex-none border border-warn/50 text-warn" onClick={() => { void askRemove(e); }} />
                    <Label info={e} />
                    <span className="sr-only">
                      <button type="button" disabled={!i} onClick={() => move(e, -1)}>{e.name}を上へ</button>
                      <button type="button" disabled={i === exerciseInfos.length - 1} onClick={() => move(e, 1)}>{e.name}を下へ</button>
                    </span>
                    <IconButton name="grip" label={`${e.name}を並べ替える（つまんで動かすか、上下の矢印キー）`} className="pop-in -mr-2.5 flex-none cursor-grab touch-none" {...grip(e.id)} />
                  </div>
                  : <button type="button" className="row gap-3.5 border-b-0" onClick={() => openOverlay({ kind: 'exercise', id: e.id })}>
                    <PartMark muscle={e.primary} />
                    <Label info={e} />
                    <span className="-mr-1 flex w-[38px] flex-none justify-end text-ice opacity-70"><Icon name="next" size={20} /></span>
                  </button>}
              </li>
            ))}
          </ul>
          <p className="sr-only" aria-live="polite">{said}</p>
        </>}
      <AddSheet open={adding} onClose={() => setAdding(false)} onAdded={added} />
    </SubPage>
  );
}

function Label({ info }: { info: ExerciseInfo }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="row-title block">{info.name}<Marks info={info} /></span>
      {/* 部位の名前の途中では折り返さない */}
      <span className={`row-sub block ${info.primary ? '' : 'text-ice'}`}>{describeParts(info)?.match(/[^・\u3000]+[・\u3000]?/g)?.map((name, i) => <span key={i} className="whitespace-nowrap">{name}</span>) ?? '部位: 未設定'}</span>
    </span>
  );
}

/** メモ・動画がある印 */
function Marks({ info }: { info: ExerciseInfo }) {
  if (!info.notes && !info.videoUrl) return null;
  return (
    <span className="ml-2 inline-flex gap-1 align-[-3px] text-ice opacity-80">
      {info.notes && <><Icon name="note" size={18} /><span className="sr-only">メモあり</span></>}
      {info.videoUrl && <><Icon name="play" size={18} /><span className="sr-only">動画あり</span></>}
    </span>
  );
}
