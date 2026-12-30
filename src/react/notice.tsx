// 同期の知らせ。通信できないだけのときは、歯車の横のしるし（押すと全文と操作）。選んでほしいこと・保存の失敗は、画面の上に開いて出す
import { useState } from 'react';
import { bannerStore, type Banner } from '../navigation.ts';
import { hasLater, isQuiet } from '../notice.ts';
import { state } from '../state.ts';
import { createStore } from '../store.ts';
import type { BannerAction } from '../sync.ts';
import { GhostButton, IconButton, PrimaryButton } from './buttons.tsx';
import { useStore } from './store.ts';
import { toast } from './toast.tsx';
import { useAppState } from './use-app-state.ts';

/** 開くか・たたむかを、人が選んだ知らせ。別の知らせに変わったら、選び直し */
const choiceStore = createStore<{ banner: Banner; open: boolean } | null>(null);

function useNotice(): { banner: Banner | null; open: boolean } {
  const banner = useStore(bannerStore);
  const choice = useStore(choiceStore);
  if (!banner) return { banner, open: false };
  return { banner, open: choice?.banner === banner ? choice.open : !isQuiet(banner) };
}

/** 歯車の横のしるし。知らせがあって、たたんであるときだけ出る */
export function NoticeMark() {
  const { banner, open } = useNotice();
  const { outbox } = useAppState();
  if (!banner || open) return null;
  const quiet = isQuiet(banner);
  return (
    <IconButton
      name={quiet ? 'offline' : 'alert'} className={quiet ? '' : 'text-warn'}
      label={quiet ? `通信できません。送れていない変更 ${outbox.length}件` : '確かめてほしいことがあります'}
      onClick={() => choiceStore.set({ banner, open: true })}
    />
  );
}

/** 開いた知らせ。シートや押した先の画面が開いていても、いちばん上に出る（アプリの枠が1つだけ置く） */
export function NoticeCard() {
  const { banner, open } = useNotice();
  const [busy, setBusy] = useState(false);
  if (!banner || !open) return null;
  // 通信の失敗の2行目は、機械の言葉（TypeError など）。小さく出す
  const [main, ...rest] = isQuiet(banner) ? banner.msg.split('\n') : [banner.msg];
  const detail = rest.join('\n');
  const run = async (a: BannerAction): Promise<void> => {
    setBusy(true);
    try {
      await a.onclick();
      const now = bannerStore.get();
      if (now && now !== banner && isQuiet(now)) toast('まだ通信できません。つながったら、自動で送ります');
    } finally { setBusy(false); }
  };
  return (
    <div className="card notice" role="alert">
      <p className="text-15 whitespace-pre-line [overflow-wrap:anywhere] select-text">{main}</p>
      {detail && <p className="text-13 text-mist [overflow-wrap:anywhere] select-text">{detail}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {banner.actions.map(a => a.primary
          ? <PrimaryButton key={a.label} small disabled={busy} onClick={() => { void run(a); }}>{a.label}</PrimaryButton>
          : <GhostButton key={a.label} small disabled={busy} onClick={() => { void run(a); }}>{a.label}</GhostButton>)}
        {!hasLater(banner) && <GhostButton small onClick={() => choiceStore.set({ banner, open: false })}>{state.sendBlocked ? 'あとで選ぶ' : '閉じる'}</GhostButton>}
      </div>
    </div>
  );
}
