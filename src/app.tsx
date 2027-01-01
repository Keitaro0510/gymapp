// アプリの枠: ログイン・下のタブ・重ねて開く画面・知らせ。
// 画面そのものは src/screens/、移動は src/navigation.ts、部品は src/react/
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { loginWithGoogle } from './auth.ts';
import { FormPage } from './forms/form-page.tsx';
import { closeOverlayOf, goTab, loginStore, overlayStore, tabStore, type Overlay, type Tab } from './navigation.ts';
import { ConfirmHost } from './react/confirm.tsx';
import { ErrorBoundary, Icon, PrimaryButton, SubPage, useStore, Water, type IconName } from './react/index.ts';
import { OverlayContext } from './react/layers.tsx';
import { NoticeCard } from './react/notice.tsx';
import { watchSecondTap } from './react/second-tap.ts';
import { ToastHost } from './react/toast.tsx';
import { AnalysisScreen } from './screens/analysis/index.tsx';
import { CalendarScreen } from './screens/calendar/index.tsx';
import { ExercisePage, ExercisesPage } from './screens/exercise/index.tsx';
import { LogScreen } from './screens/log/index.tsx';
import { RecapPage } from './screens/recap/index.tsx';
import { SettingsPage } from './screens/settings/index.tsx';
import { TodayScreen } from './screens/today/index.tsx';
import { MenuSheet } from './screens/today/menu-sheet.tsx';
import { MuscleSheet } from './screens/today/muscle-sheet.tsx';

const TABS: readonly { id: Tab; label: string; icon: IconName; screen(): ReactNode }[] = [
  { id: 'today', label: '今日', icon: 'today', screen: () => <TodayScreen /> },
  { id: 'log', label: '記録', icon: 'log', screen: () => <LogScreen /> },
  { id: 'calendar', label: 'カレンダー', icon: 'calendar', screen: () => <CalendarScreen /> },
  { id: 'analysis', label: '分析', icon: 'analysis', screen: () => <AnalysisScreen /> },
];

export function App() {
  const login = useStore(loginStore);
  useEffect(() => watchSecondTap(window), []);
  useEffect(() => {
    if (login === 'loading') return;
    // 起動できた印。index.html の備え（前の版を開く・読み込み直す）を引っ込める
    window.__started = true;
    document.documentElement.removeAttribute('data-boot-failed');
  }, [login]);
  return (
    <div className="app">
      <ErrorBoundary>
        {login === 'login' && <LoginScreen />}
        {login === 'app' && <Main />}
      </ErrorBoundary>
      {login === 'app' && <NoticeCard />}
      <ConfirmHost />
      <ToastHost />
    </div>
  );
}

function Main() {
  const tab = useStore(tabStore);
  const at = Math.max(0, TABS.findIndex(t => t.id === tab));
  return <>
    <main className="app-main">
      {/* 開いているタブだけを置く。離れたら片付ける（続きは、画面の外の store に持つ） */}
      <ErrorBoundary key={tab} frame={body => <div className="screen scroll">{body}</div>}>{TABS[at]?.screen()}</ErrorBoundary>
    </main>
    <nav className="tabbar" aria-label="画面の切り替え">
      <i className="beam" style={{ transform: `translateX(${at * 100}%)` }} />
      {TABS.map(t => (
        <button key={t.id} type="button" aria-current={t.id === tab ? 'page' : undefined} onClick={() => goTab(t.id)}>
          <Icon name={t.icon} size={25} />{t.label}
        </button>
      ))}
    </nav>
    <OverlayHost />
  </>;
}

function LoginScreen() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const login = async (): Promise<void> => {
    setBusy(true);
    setError(false);
    try {
      await loginWithGoogle(); // うまくいけば、Google の画面に移る
    } catch (e) {
      console.warn('ログインの画面を開けませんでした', e);
      setError(true);
    } finally { setBusy(false); }
  };
  return (
    <section className="relative flex flex-1 animate-[rise_.6s_var(--ease-out)] flex-col justify-end overflow-hidden px-5 pb-[calc(28px+var(--safe-b))]">
      <Water level={.42} />
      <div className="relative mb-auto pt-[calc(18dvh+var(--safe-t))]">
        <h1 className="text-[34px] leading-tight font-semibold">筋トレ記録</h1>
        <p className="mt-2 text-15 text-ice">次の重さと、休めた部位がわかります</p>
      </div>
      <div className="relative">
        {error && <p role="alert" className="mb-3 text-center text-14 text-warn">ログインの画面を開けませんでした。通信を確かめて、もう一度押してください。</p>}
        <PrimaryButton disabled={busy} onClick={() => { void login(); }}>Google でログイン</PrimaryButton>
        <p className="mt-3 text-center text-13 text-ice">maney-app と同じアカウントでログインします</p>
      </div>
    </section>
  );
}

// ---------- 重ねて開く画面 ----------

function OverlayPage({ overlay: o, close }: { overlay: Overlay; close(): void }): ReactNode {
  switch (o.kind) {
    case 'settings': return <SettingsPage />;
    case 'exercises': return <ExercisesPage />;
    case 'exercise': return <ExercisePage id={o.id} />;
    case 'recap': return <RecapPage period={o.period} start={o.start} />;
    case 'menu': return <MenuSheet part={o.part} lead={o.with} onClose={close} />;
    case 'muscle': return <MuscleSheet muscle={o.muscle} onClose={close} />;
    case 'form': return <FormPage ex={o.ex} />;
  }
}

/** 重ねて開いている画面を描く。閉じたものも、閉じる動きが終わるまでは残す */
function OverlayHost() {
  const open = useStore(overlayStore);
  const [mounted, setMounted] = useState(open);
  const added = open.filter(o => !mounted.includes(o));
  if (added.length) setMounted([...mounted, ...added]);
  const drop = useCallback((o: Overlay) => setMounted(list => list.filter(x => x !== o)), []);
  return mounted.map(o => <OverlayItem key={keyOf(o)} overlay={o} open={open.includes(o)} onExited={drop} />);
}

/** 開くたびに別の番号（同じ種目を開き直しても、前の画面とまざらない） */
const keys = new WeakMap<Overlay, number>();
let nextKey = 0;
function keyOf(o: Overlay): number {
  let key = keys.get(o);
  if (key === undefined) keys.set(o, key = ++nextKey);
  return key;
}

function OverlayItem({ overlay, open, onExited }: { overlay: Overlay; open: boolean; onExited(o: Overlay): void }) {
  const root = useRef<object | null>(null);
  const [frame, setFrame] = useState(() => ({ overlay, open, root, onExited: () => onExited(overlay) }));
  if (frame.open !== open) setFrame({ ...frame, open });
  const close = useCallback(() => closeOverlayOf(overlay), [overlay]);
  // 閉じる動きの終わりが届かなくても、残したままにしない
  useLayoutEffect(() => {
    if (open) return;
    const t = setTimeout(() => onExited(overlay), 900);
    return () => clearTimeout(t);
  }, [open, overlay, onExited]);
  return (
    <OverlayContext value={frame}>
      <ErrorBoundary frame={body => <SubPage title="" onClose={close}>{body}</SubPage>}>
        <OverlayPage overlay={overlay} close={close} />
      </ErrorBoundary>
    </OverlayContext>
  );
}
