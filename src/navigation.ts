// 画面の移動と、画面の外枠の状態: タブ・重ねて開く画面・「戻る」・同期の知らせ・ログイン。
// React を読まないので、Node のテストからも、React の外（同期・ログイン）からも使える。React では useStore（src/react/store.ts）で読む。
//
// 「戻る」（iPhone の端からの戻る動作・Android の戻るボタン）は、いちばん上に開いているものを1つ閉じる。
// - 開いているものを layers に1本で持つ: 重ねて開く画面（openOverlay）と、画面の中だけで開くもの（pushLayer。シート・数字の入力・確かめの画面）
// - ブラウザの履歴の深さ（history.state.gymDepth）を、layers の数にそろえる（syncHistory）。
//   足りなければ積み、多ければもどす。どこかでずれても、次にそろう
import type { MenuTarget } from './coach/types.ts';
import type { Muscle } from './muscles.ts';
import { createStore, type Store } from './store.ts';
import type { BannerAction } from './sync.ts';

export type Tab = 'today' | 'log' | 'calendar' | 'analysis';

/** 重ねて開く画面 */
export type Overlay =
  | { kind: 'settings' }
  | { kind: 'exercises' }
  | { kind: 'exercise'; id: string }
  /** ふり返り。start は、その月・年の最初の日（YYYY-MM-DD） */
  | { kind: 'recap'; period: 'month' | 'year'; start: string }
  /** with は、必ず入れる種目 */
  | { kind: 'menu'; part?: MenuTarget; with?: string }
  | { kind: 'muscle'; muscle: Muscle }
  /** 種目のフォーム（3D の体が動いて見せる。全画面） */
  | { kind: 'form'; ex: string };

export interface Banner { msg: string; actions: BannerAction[] }

export const tabStore: Store<Tab> = createStore<Tab>('today');
/** 増えるたびに、開いているタブが一番上にもどる（Screen が見ている） */
export const topStore: Store<number> = createStore(0);
/** 重ねて開いている画面（下から順）。変えるときは openOverlay・closeOverlay を使う */
export const overlayStore: Store<readonly Overlay[]> = createStore<readonly Overlay[]>([]);
/** 同期の知らせ（通信できない・競合など）。出すものがなければ null */
export const bannerStore: Store<Banner | null> = createStore<Banner | null>(null);
export const loginStore: Store<'loading' | 'login' | 'app'> = createStore<'loading' | 'login' | 'app'>('loading');
/** ホーム画面に追加できるとき、その手続きを始める関数（Android の Chrome など。iPhone では出ない） */
export const installStore: Store<(() => void) | null> = createStore<(() => void) | null>(null);

interface Layer {
  /** 画面の中だけで開くものは null */
  overlay: Overlay | null;
  /** 「戻る」で閉じるとき */
  onBack(): void;
}
let layers: readonly Layer[] = [];

function setLayers(next: readonly Layer[]): void {
  layers = next;
  const overlays = layers.flatMap(l => (l.overlay ? [l.overlay] : []));
  const now = overlayStore.get();
  if (overlays.length !== now.length || overlays.some((o, i) => o !== now[i])) overlayStore.set(overlays);
  syncHistory();
}

const topOverlay = (): Overlay | undefined => overlayStore.get().at(-1);

/** 重ねて開く。同じ画面がいちばん上に開いていれば、何もしない（二度押しで2枚重ねない） */
export function openOverlay(o: Overlay): void {
  const top = topOverlay();
  if (top && JSON.stringify(top) === JSON.stringify(o)) return;
  const overlay = { ...o }; // 開くたびに別のもの（同じ中身でも、開き直したら新しい画面）
  setLayers([...layers, { overlay, onBack: () => closeOverlayOf(overlay) }]);
}

/** いちばん上に重ねた画面を閉じる */
export function closeOverlay(): void {
  const top = topOverlay();
  if (top) closeOverlayOf(top);
}

/** その画面と、その上に重なっているものを閉じる。もう閉じていれば何もしない（二重に呼んでも、ほかを閉じない） */
export function closeOverlayOf(o: Overlay): void {
  const i = layers.findIndex(l => l.overlay === o);
  if (i >= 0) setLayers(layers.slice(0, i));
}

/**
 * 画面の中だけで開くもの（シート・確かめの画面など）を、「戻る」で閉じられるようにする。
 * 閉じたら、戻り値を呼んで外す。「戻る」では onBack を呼ぶだけで、外すのは閉じた側の役目（閉じなければ、次の「戻る」も受ける）
 */
export function pushLayer(onBack: () => void): () => void {
  const layer: Layer = { overlay: null, onBack };
  setLayers([...layers, layer]);
  return () => { if (layers.includes(layer)) setLayers(layers.filter(l => l !== layer)); };
}

/** タブを開く。重ねた画面はすべて閉じ、一番上から見せる */
export function goTab(tab: Tab): void {
  const inScreen = layers.filter(l => !l.overlay);
  setLayers(inScreen);
  // ほかのタブに移るときは、画面ごと片付くので、中のシートも閉じる。同じタブのときは、閉じるように伝える
  if (tabStore.get() === tab) for (const l of [...inScreen].reverse()) l.onBack();
  tabStore.set(tab);
  topStore.set(n => n + 1);
}

// ---------- ブラウザの履歴 ----------

type HistoryWindow = Pick<Window, 'history' | 'document' | 'addEventListener'>;
let win: HistoryWindow | null = null;
let giveUpMs = 500;
/** 自分で履歴をもどして、popstate を待っている */
let waiting: ReturnType<typeof setTimeout> | null = null;
/** 「戻る」を受けて、画面が閉じるのを待っている */
let settling = false;

function historyDepth(): number {
  const d = (win?.history.state as { gymDepth?: unknown } | null)?.gymDepth;
  return typeof d === 'number' && d > 0 ? d : 0;
}

/** 履歴の深さを、開いているものの数にそろえる */
function syncHistory(): void {
  if (!win || waiting || settling) return;
  const { history } = win;
  const depth = historyDepth();
  const want = layers.length;
  if (depth < want) {
    try {
      for (let d = depth + 1; d <= want; d++) history.pushState({ gymDepth: d }, '');
    } catch { /* 積めなくても（短い間に多すぎるなど）、画面のボタンで閉じられる */ }
  } else if (depth > want) {
    waiting = setTimeout(() => {
      waiting = null;
      // もどれなかった。今の場所を、開いているものの数とみなす（くり返さないように）
      if (historyDepth() > layers.length) history.replaceState({ gymDepth: layers.length }, '');
      syncHistory();
    }, giveUpMs);
    history.go(want - depth);
  }
}

function onPopState(e: PopStateEvent): void {
  if (waiting) { clearTimeout(waiting); waiting = null; syncHistory(); return; }
  const closing = layers.slice(historyDepth()).reverse();
  if (!closing.length) { syncHistory(); return; }
  if (e.hasUAVisualTransition) skipAnimation();
  settling = true;
  for (const l of closing) l.onBack();
  setTimeout(() => { settling = false; syncHistory(); }, 0);
}

/** 端からの戻る動作では、ブラウザがもう画面を動かして見せている。閉じる動きを重ねない */
function skipAnimation(): void {
  const root = win?.document.documentElement;
  root?.toggleAttribute('data-no-anim', true);
  setTimeout(() => root?.toggleAttribute('data-no-anim', false), 150);
}

/** 「戻る」を受け始める（src/bootstrap.ts が1回呼ぶ） */
export function startHistory(w: HistoryWindow, options: { giveUpMs?: number } = {}): void {
  win = w;
  giveUpMs = options.giveUpMs ?? 500;
  w.addEventListener('popstate', onPopState);
  syncHistory(); // 開いたまま読み込み直したときの、残りの深さをもどす
}

/** 最初の状態にもどす（テストと、開発用の画面だけで使う） */
export function resetNavigation(): void {
  win = null;
  if (waiting) clearTimeout(waiting);
  waiting = null;
  settling = false;
  layers = [];
  overlayStore.set([]);
  tabStore.set('today');
}
