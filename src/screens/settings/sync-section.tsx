// 同期の状態: 送れていない件数・最後に読み込んだ時刻・ログインしているアカウント。送るのを止めているときは、ここでも選べる
import { useState } from 'react';
import { bannerStore } from '../../navigation.ts';
import { GhostButton, Icon, Section, useAppState, useStore, type IconName } from '../../react/index.ts';
import { resyncRemote } from '../../sync.ts';
import { dateText } from '../exercise/recent.ts';
import { syncSummary, type SyncSummary } from './summary.ts';

const ICON: Record<SyncSummary['kind'], IconName> = { saved: 'check', waiting: 'cloud', sending: 'cloud', stopped: 'alert', loading: 'refresh', copy: 'offline', none: 'offline' };

export function SyncSection() {
  const state = useAppState();
  const banner = useStore(bannerStore);
  const [busy, setBusy] = useState(false);
  const now = syncSummary(state);
  const stopped = now.kind === 'stopped' && banner;
  const loadedAt = state.server && new Date(state.server.loadedAt);
  const again = async (): Promise<void> => {
    setBusy(true);
    try { await resyncRemote(); } finally { setBusy(false); }
  };
  return (
    <Section title="同期" note="どの端末で開いても、同じ記録が見られます">
      <div className="flex items-start gap-3.5" role="status">
        <span className={`grid size-12 flex-none place-items-center rounded-full ${now.kind === 'saved' ? 'bg-lit text-white' : now.kind === 'stopped' ? 'border border-warn/60 text-warn' : 'border border-rim text-ice'}`}><Icon name={ICON[now.kind]} size={24} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-16 leading-snug font-semibold">{now.text}</p>
          {now.sub && <p className="mt-1 text-14 text-ice">{now.sub}</p>}
          {loadedAt && !Number.isNaN(loadedAt.getTime()) && <p className="mt-1 text-13 text-mist">最後に読み込んだのは {dateText(loadedAt, new Date())} {loadedAt.getHours()}:{String(loadedAt.getMinutes()).padStart(2, '0')}</p>}
          {state.currentUser?.email && <p className="text-13 text-mist [overflow-wrap:anywhere]">アカウント: {state.currentUser.email}</p>}
        </div>
      </div>
      {stopped
        ? <div className="mt-4">
          <p className="text-14 whitespace-pre-line text-ice">{banner.msg}</p>
          <div className="mt-3 flex flex-wrap gap-2">{banner.actions.map(a => <GhostButton key={a.label} small className="flex-1 whitespace-nowrap" onClick={() => { void a.onclick(); }}>{a.label}</GhostButton>)}</div>
        </div>
        : <GhostButton small icon="refresh" className="mt-4 w-full" disabled={busy || state.sending || state.loadingRemote} onClick={() => { void again(); }}>{state.outbox.length ? 'いま送る' : '読み込み直す'}</GhostButton>}
    </Section>
  );
}
