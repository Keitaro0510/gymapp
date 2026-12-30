// 体の部品の確かめ用のページの中身。window.view.set({...}) で、画面の外のスクリプトからも動かせる。
// ?still で静止画だけ、?strict で React の StrictMode
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/styles/app.css';
import { AvatarStill } from '../../src/avatar/avatar-still.tsx';
import { AvatarView } from '../../src/avatar/avatar-view.tsx';
import type { AvatarViewProps } from '../../src/avatar/avatar-view.tsx';

const query = new URLSearchParams(location.search), events: string[] = [];
type State = Omit<AvatarViewProps, 'onSide' | 'onPick'> & { shown: boolean };

const first: State = {
  shown: true, side: 'front', palette: 'load', className: 'stage',
  levels: { chest: 1, delt_front: 0.7, triceps: 0.6, lats: 0.35, abs: 0.2 },
  labels: [{ muscle: 'chest', title: '胸', value: '100', unit: '%' }, { muscle: 'delt_front', title: '肩の前', value: '70', unit: '%' }, { muscle: 'abs', title: '腹', value: '20', unit: '%' }],
};

function Page() {
  const [state, setState] = useState(first);
  const set = (next: Partial<State>) => setState(s => ({ ...s, ...next }));
  Object.assign(window, { view: { set, events, state } });
  if (!state.shown) return null;
  const onPick: AvatarViewProps['onPick'] = m => { events.push(`pick ${m}`); set({ selected: m }); };
  const { shown, ...p } = state;
  return query.has('still')
    ? <AvatarStill {...p} onPick={onPick} />
    : <AvatarView {...p} onPick={onPick} onSide={side => { events.push(`side ${side}`); set({ side }); }} />;
}
createRoot(document.getElementById('root')!).render(query.has('strict') ? <StrictMode><Page /></StrictMode> : <Page />);
