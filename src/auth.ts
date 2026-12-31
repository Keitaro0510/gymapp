// ログインと起動の流れ。作りは maney-app の src/auth.ts と同じ。
// - ログインの状態は maney-app と共有する（保存キーが同じ。src/env.ts）。maney-app でログイン済みなら、ここでもログイン済みになる
// - DOM には触らず、src/bootstrap.ts から渡す AuthUi だけを呼ぶ
// - 圏外でも始められる: ログインの期限は1時間で切れ、更新には通信が要る。ジムの圏外で開いたときに待たせたり、ログイン画面にもどしたりしないように、
//   端末にログインが残っていれば、期限によらず、その人の端末の記録ですぐ始める。更新は裏で進み、できたら読み込み直す
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import type { Op, Server } from './data.ts';
import { ENV } from './env.ts';
import { state } from './state.ts';
import { flushOutbox, loadRemote, loadStored, rebuildView, resyncRemote, type UiPort } from './sync.ts';

/** 流れが画面に頼むこと */
export interface AuthUi extends Pick<UiPort, 'updateSyncStatus'> {
  showLogin(): void;
  /** ログイン画面を閉じ、アプリを出す */
  hideLogin(user: User): void;
  /** 端末の写しで、最初の画面を描く */
  renderFirst(): void;
  /** サーバーから読み込んで送り終えたあとに呼ぶ（この端末の古い記録の案内） */
  afterSync(): void;
}

export interface AuthDeps {
  supa: Pick<SupabaseClient, 'auth'>;
  ui: AuthUi;
  /** ログインしたあとに戻る場所 */
  currentUrl?(): string;
  /** 端末に残っているログインの人。期限が切れていてもよい（だれの記録かを知るためだけに使う） */
  savedUser?(): User | null;
}

type Deps = Required<AuthDeps>;
let deps: Deps | null = null;

/** 起動するときに src/bootstrap.ts が1回呼ぶ（テストは何度でも呼んでよい） */
export function initAuth(d: AuthDeps): void {
  deps = { currentUrl: () => globalThis.location.origin + globalThis.location.pathname, savedUser: readSavedUser, ...d };
}

/** 端末に残っているログインの状態（Supabase の部品が保存した JSON）から、人を読む。形が違えば null */
export function savedUserFrom(text: string | null): User | null {
  try {
    const session = JSON.parse(text ?? 'null') as Partial<Session> | null;
    return session?.refresh_token && session.user?.id ? session.user : null;
  } catch { return null; }
}

/** 読むだけ。maney-app と共有しているので、消したり書き換えたりしない */
function readSavedUser(): User | null {
  try { return savedUserFrom(globalThis.localStorage.getItem(ENV.authStorageKey)); } catch { return null; }
}

function need(): Deps {
  if (!deps) throw new Error('ログインの流れ（src/auth.ts）を、initAuth の前に使いました');
  return deps;
}

export async function loginWithGoogle(): Promise<void> {
  const { supa, currentUrl } = need();
  await supa.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: currentUrl() }, // ログイン後に、このアプリに戻る
  });
}

/** ログインした直後: 端末に保存したサーバーの写しと送信待ちをすぐ表示し、そのあとサーバーから読み込んで送る */
export async function startWithUser(user: User): Promise<void> {
  const { ui } = need();
  state.currentUser = user;
  ui.hideLogin(user);
  state.server = loadStored<Server>('server');
  state.outbox = loadStored<Op[]>('outbox') || [];
  rebuildView();
  ui.updateSyncStatus();
  ui.renderFirst();
  await loadRemote();
  await flushOutbox();
  ui.afterSync();
}

/** ログインが切れた（maney-app でログアウトしたときにも）。画面の記録を消して、ログイン画面を出す。端末に保存した写しと送信待ちは残る */
function signedOut(): void {
  state.currentUser = null;
  state.remoteReady = false;
  state.server = null;
  state.outbox = [];
  state.workouts = [];
  state.exercises = [];
  state.exerciseInfos = [];
  state.partsByName = new Map();
  need().ui.showLogin();
}

/** アプリを開いたとき（src/bootstrap.ts が最後に1回呼ぶ） */
export async function loadData(): Promise<void> {
  const { supa, savedUser } = need();
  // 同じ人では二度始めない（アプリにもどってきたときにも SIGNED_IN が届くため）
  const begin = (user: User): void => { if (state.currentUser?.id !== user.id) void startWithUser(user); };

  // ログインの変化を見張る（Google からもどってきたとき・ログアウト・期限の更新）。始めの読み込みの途中に起きても受けられるように、先に登録する
  supa.auth.onAuthStateChange((event: string, session: Session | null) => {
    if (event === 'SIGNED_IN' && session) begin(session.user);
    else if (event === 'SIGNED_OUT') signedOut();
    // 圏外で始めたあとに、期限の更新ができた。まだ読めていない・送れていないものがあれば、やり直す
    // （この関数の中で Supabase を呼ぶと待ち合ってしまうので、終わってから）
    else if (event === 'TOKEN_REFRESHED' && (!state.remoteReady || state.outbox.length)) setTimeout(() => { void resyncRemote(); }, 0);
  });

  const saved = savedUser();
  if (saved) begin(saved);

  // 期限が切れていれば、ここで更新する。圏外では、あきらめて null が返るまで30秒ほどかかる
  const { data: { session } } = await supa.auth.getSession();
  if (session) begin(session.user);
  else if (!savedUser()) signedOut(); // 端末にログインが残っていれば、通信できないだけ。そのまま使う
}
