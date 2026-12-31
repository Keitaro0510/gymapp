// アプリの起動。ログイン・同期・「戻る」・日付・新しい版の見張りをつなぐ。src/main.tsx が1回だけ呼ぶ。
// Supabase のクライアントは、ここで作る。ほかで使うときは getSupa()（src/supa.ts）
import { watchAppUpdates } from './app-update.ts';
import { initAuth, loadData } from './auth.ts';
import { watchDay } from './clock.ts';
import type { SupaClient } from './data.ts';
import { downloadJson } from './download.ts';
import { ENV } from './env.ts';
import { offerLegacyImport } from './legacy.ts';
import { bannerStore, goTab, installStore, loginStore, startHistory } from './navigation.ts';
import { toast } from './react/toast.tsx';
import { watchRest } from './screens/log/rest.ts';
import { draftStore, loadDraft } from './session.ts';
import { notifyChange } from './state.ts';
import { initSync, resyncRemote, type BannerAction } from './sync.ts';
import { createSupa } from './supa.ts';

export function start(): void {
  // 前の版（old/）などから「戻る」で、閉じる前の画面のまま復元されたとき。
  // 端末の送信待ちが、その間に前の版で変わっているかもしれない。古いメモリのまま保存すると上書きしてしまうので、必ず読み込み直す
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });

  startHistory(window);
  watchDay({ win: window, doc: document, now: () => new Date() });

  const supa = createSupa(ENV);
  const showBanner = (msg: string, actions: BannerAction[]): void => bannerStore.set({ msg, actions });
  const hideBanner = (): void => bannerStore.set(null);
  initSync({
    supa: supa as unknown as SupaClient,
    storagePrefix: ENV.storagePrefix,
    ui: { showBanner, hideBanner, renderCurrentSection: notifyChange, updateSyncStatus: notifyChange, downloadJson },
  });
  initAuth({
    supa,
    ui: {
      showLogin() { hideBanner(); loginStore.set('login'); },
      hideLogin: () => loginStore.set('app'),
      updateSyncStatus: notifyChange,
      renderFirst() {
        // 入力中の記録を読む。セットがあれば、記録の画面から始める（iPhone がアプリを閉じても、続きから）
        loadDraft();
        if (draftStore.get().sets.length) goTab('log');
        watchRest();
      },
      afterSync: () => offerLegacyImport({ showBanner, hideBanner, toast }),
    },
  });

  // アプリに戻ってきたとき・通信が戻ったとき: 送れていない変更を送って、読み込み直す
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void resyncRemote(); });
  window.addEventListener('online', () => { void resyncRemote(); });

  offerInstall();
  if (import.meta.env.PROD) void startServiceWorker();
  void loadData();
}

// ---------- ホーム画面に追加 ----------
interface BeforeInstallPromptEvent extends Event { prompt: () => Promise<void> }

/** ホーム画面に追加できるブラウザ（Android の Chrome など。iPhone では起きない）で、案内を出す。設定の画面からも installStore で始められる */
function offerInstall(): void {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    const add = (): void => { installStore.set(null); void (e as BeforeInstallPromptEvent).prompt(); };
    installStore.set(() => add);
    toast('ホーム画面に追加できます', { label: '追加', onClick: add });
  });
}

// ---------- Service Worker（公開したビルドだけ。開発中は登録しない） ----------
const CHECK_FILES_MS = 60 * 60 * 1000;

async function startServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const container = navigator.serviceWorker;
  try {
    const registration = await container.register('./sw.js');
    watchAppUpdates(registration, {
      container, doc: document, now: () => performance.now(), reload: () => location.reload(),
      notify: reload => toast('新しい版があります', { label: '読み込み直す', onClick: reload }, { stay: true }),
    });
    // 端末に入れてあるファイルが欠けていたら、入れ直してもらう（同じ住所の別のアプリの更新で消えることがある。前の版 old/ もここで入る）。
    // 起動のたびと、閉じずに使い続けているときは1時間に1回まで
    let checkedAt = -Infinity;
    const checkFiles = async (): Promise<void> => {
      if (document.visibilityState !== 'visible' || performance.now() - checkedAt < CHECK_FILES_MS) return;
      checkedAt = performance.now();
      (await container.ready).active?.postMessage({ type: 'check-files' });
    };
    await checkFiles();
    document.addEventListener('visibilitychange', () => { void checkFiles(); });
  } catch (e) {
    console.warn('Service Worker を登録できませんでした（圏外では開けません）:', e);
  }
}
