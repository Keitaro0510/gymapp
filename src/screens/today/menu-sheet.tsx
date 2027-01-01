// メニューを組むシート。部位と時間を選ぶと、その場で組み直す。種目は1つずつ、替えられる・外せる
import { useMemo, useState } from 'react';
import { buildMenu, menuMinutes, swapOptions } from '../../coach/menu.ts';
import { MENU_PARTS, partStatuses } from '../../coach/parts.ts';
import { muscleRecovery } from '../../coach/recovery.ts';
import type { MenuItem, MenuTarget } from '../../coach/types.ts';
import { FormButton } from '../../forms/form-page.tsx';
import { goTab, openOverlay } from '../../navigation.ts';
import { Empty, GhostButton, Icon, PrimaryButton, Sheet, toast, useAppState, useStore } from '../../react/index.ts';
import { setPlan } from '../../session.ts';
import { settingsStore } from '../../settings.ts';
import { MINUTES, menuSource, saveMinutes, savedMinutes } from './menu-input.ts';
import './today.css';

/** 重さ・回数・セット。初めての種目は重さが決まっていない（0 は自重とは限らない）。幅に入らないときは、「×」の前で折り返す */
export function Amount({ item: { kg, reps, sets, change } }: { item: MenuItem }) {
  return (
    <p className="menu-amount num">
      {change !== 'first' && <span>{kg > 0 ? <>{kg}<small>kg</small></> : <small className="text-15">自重</small>}</span>}
      <span>{change !== 'first' && <i>×</i>}{reps}<small>回</small></span>
      <span><i>×</i>{sets}<small>セット</small>{change === 'up' && <b className="menu-up"><Icon name="up" size={18} /></b>}</span>
    </p>
  );
}

function MenuRow({ item, onSwap }: { item: MenuItem; onSwap(): void }) {
  return (
    <li className="menu-row">
      <div className="min-w-0 flex-1">
        <p className="text-16 leading-snug font-semibold [overflow-wrap:anywhere]">{item.ex}</p>
        <Amount item={item} />
      </div>
      <div className="flex flex-none">
        <FormButton ex={item.ex} className="menu-act" />
        <button type="button" className="btn btn-ghost btn-small menu-act" aria-label={`${item.ex}を替える・外す`} onClick={onSwap}><Icon name="refresh" size={20} />替える</button>
      </div>
      {item.reason && <p className="menu-why">{item.reason}</p>}
    </li>
  );
}

export function MenuSheet({ part, lead, onClose }: { part?: MenuTarget; lead?: string; onClose(): void }) {
  const { workouts, partsByName, exerciseInfos } = useAppState(), settings = useStore(settingsStore);
  const [now] = useState(() => new Date());
  const [target, setTarget] = useState<MenuTarget>(part ?? 'auto');
  const [minutes, setMinutes] = useState(savedMinutes);
  /** 外した・替えた種目。組み直しても、また入れない */
  const [dropped, setDropped] = useState<readonly string[]>([]);
  const [excluded, setExcluded] = useState<readonly string[]>([]);
  const [edit, setEdit] = useState<{ key: string; items: readonly MenuItem[] } | null>(null);
  const [swapping, setSwapping] = useState<string | null>(null);

  const source = useMemo(() => menuSource({ workouts, partsByName, exerciseInfos }, settings, now), [workouts, partsByName, exerciseInfos, settings, now]);
  // 必ず入れる種目は、時間を変えても残す。別の部位を選んだら入れない（はじめの部位にもどせば、また入る）
  const menu = useMemo(() => buildMenu({ ...source, target, minutes, exclude: excluded, with: target === part ? lead : undefined }), [source, target, minutes, excluded, part, lead]);
  const statuses = useMemo(() => partStatuses(workouts, partsByName, muscleRecovery(workouts, partsByName, now), now), [workouts, partsByName, now]);
  const key = JSON.stringify([target, minutes, excluded]);
  const items = edit?.key === key ? edit.items : menu?.items ?? [];
  const options = useMemo(() => (menu && swapping ? swapOptions({ ...menu, items: [...items] }, swapping, { ...source, target, minutes, exclude: dropped }) : []), [menu, items, swapping, source, target, minutes, dropped]);

  const rebuild = (next: { target?: MenuTarget; minutes?: number }): void => {
    setExcluded(dropped);
    if (next.target) setTarget(next.target);
    if (next.minutes) { setMinutes(next.minutes); saveMinutes(next.minutes); }
  };
  const swap = (to: MenuItem): void => {
    setEdit({ key, items: items.map(i => (i.ex === swapping ? to : i)) });
    setDropped([...dropped.filter(d => d !== to.ex), swapping ?? '']);
    setSwapping(null);
  };
  const remove = (ex: string): void => {
    const before = items;
    setEdit({ key, items: items.filter(i => i.ex !== ex) });
    setDropped([...dropped, ex]);
    setSwapping(null);
    toast(`${ex}を外しました`, { label: '元にもどす', onClick: () => { setEdit({ key, items: before }); setDropped(d => d.filter(x => x !== ex)); } });
  };

  const has = (id: MenuTarget): boolean => exerciseInfos.some(e => { const m = partsByName.get(e.name)?.primary; return m && (id === 'auto' || MENU_PARTS.find(p => p.id === id)?.muscles.includes(m)); });
  return (
    <Sheet open onClose={onClose} title="メニューを組む" className="menu" footer={items.length > 0 && <>
      <div className="menu-total"><p>{menu?.why}</p><p className="flex-none">約<b className="num">{menuMinutes(items)}</b>分</p></div>
      <PrimaryButton onClick={() => { setPlan(items); goTab('log'); }}>このメニューで始める</PrimaryButton>
    </>}>
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="部位">
        {[{ id: 'auto' as MenuTarget, label: 'おまかせ' }, ...MENU_PARTS].map(p => {
          const s = statuses.find(x => x.id === p.id);
          return (
            <button key={p.id} type="button" role="radio" aria-checked={target === p.id} className={`menu-part ${p.id === 'auto' ? 'col-span-2' : ''}`} onClick={() => rebuild({ target: p.id })}>
              {p.label}
              <small>{!s ? '休めた部位から' : s.days === null ? '記録なし' : s.rested ? s.days ? `${s.days}日前` : '今日' : '回復中'}</small>
            </button>
          );
        })}
      </div>
      <div className="menu-time" role="radiogroup" aria-label="時間">
        {MINUTES.map(m => <button key={m} type="button" role="radio" aria-checked={minutes === m} onClick={() => rebuild({ minutes: m })}><span className="num">{m}</span>分</button>)}
      </div>
      {items.length > 0
        ? <ul className="menu-list" key={key}>{items.map((item, i) => <MenuRow key={`${i}${item.ex}`} item={item} onSwap={() => setSwapping(item.ex)} />)}</ul>
        : <div className="menu-list">
            {has(target)
              ? <Empty title="種目がなくなりました" body="外した種目を戻すと、もう一度組めます" action={{ label: '外した種目を戻す', onClick: () => { setDropped([]); setExcluded([]); setEdit(null); } }} />
              : <Empty title={exerciseInfos.length ? 'この部位の種目がありません' : 'まだ種目がありません'} body={exerciseInfos.length ? '種目に部位を付けると、ここに入ります' : '種目を足すと、メニューを組めます'} action={{ label: '種目の一覧を開く', onClick: () => openOverlay({ kind: 'exercises' }) }} />}
          </div>}
      <Sheet open={swapping !== null} onClose={() => setSwapping(null)} title={swapping} className="menu-swap" footer={<GhostButton danger icon="close" onClick={() => { if (swapping) remove(swapping); }}>メニューから外す</GhostButton>}>
        {options.length > 0 ? <>
          <p className="text-14 text-ice">替えられる種目</p>
          <ul>{options.map(o => (
            <li key={o.ex}><button type="button" className="row !items-start py-3" onClick={() => swap(o)}>
              <span className="min-w-0 flex-1">
                <span className="row-title block">{o.ex}</span>
                <Amount item={o} />
                {o.reason && <span className="menu-why block">{o.reason}</span>}
              </span>
            </button></li>
          ))}</ul>
        </> : <p className="pb-4 text-15 text-ice">同じ部位の、ほかの種目がありません。</p>}
      </Sheet>
    </Sheet>
  );
}
