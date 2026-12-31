// 休憩の終わりの合図（音・振動・画面の光）と、記録している間は画面を消さないこと。
// 記録の画面を離れていても鳴るように、画面の外で動かす（src/bootstrap.ts が、ログインのあとに watchRest を呼ぶ）
import { goTab, overlayStore, tabStore } from '../../navigation.ts';
import { toast } from '../../react/toast.tsx';
import { draftStore, type Rest } from '../../session.ts';
import { settingsStore } from '../../settings.ts';
import { createStore, type Store } from '../../store.ts';

/** 終わってからこれより長くたっていたら（アプリを閉じていた・画面が消えていた）、音は鳴らさない。画面には「レスト終わり」が出ている */
const LATE_MS = 3000;
/** 最後に触ってから、これだけの間は画面を消さない（置き忘れて、電池を使い切らないように） */
const AWAKE_MS = 15 * 60e3;

/** 休憩が終わった合図を出した回数（画面を光らせるのに使う） */
export const restEndStore: Store<number> = createStore(0);

// ---------- 音 ----------

let audio: AudioContext | null = null;

/** iPhone は、画面を押したときに音を使えるようにしておかないと、あとで鳴らせない。休憩中に、どこかを押したら準備する（「セットを記録」を押したときも） */
function readySound(): void {
  if (!settingsStore.get().sound || !watched || watched.endsAt <= Date.now()) return;
  try {
    audio ??= new AudioContext();
    if (audio.state !== 'running') void audio.resume().catch(() => {});
  } catch { /* 音が使えなくても、画面でわかる */ }
}

/** ピッ・ピッ・ピッ（今までの版と同じ音） */
async function beep(endsAt: number): Promise<void> {
  if (!audio) return;
  try {
    if (audio.state !== 'running') { // ほかのアプリへ移ったり、電話が来たりすると、端末が音を止める
      await audio.resume();
      if (Date.now() - endsAt > LATE_MS) return; // 画面を押すまで動かなかった。今ごろ鳴らさない
    }
    for (let i = 0; i < 3; i++) {
      const osc = audio.createOscillator(), gain = audio.createGain(), start = audio.currentTime + i * .35;
      osc.frequency.value = 880;
      osc.connect(gain).connect(audio.destination);
      gain.gain.setValueAtTime(.0001, start);
      gain.gain.exponentialRampToValueAtTime(.5, start + .02);
      gain.gain.exponentialRampToValueAtTime(.0001, start + .25);
      osc.start(start);
      osc.stop(start + .3);
    }
  } catch { /* 鳴らせなくても、画面でわかる */ }
}

// ---------- 休憩の終わり ----------

let watched: Rest | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/** 終わりの時刻に合わせて待つ。もう終わっている休憩（開き直したときなど）では、知らせない */
function wait(): void {
  clearTimeout(timer);
  if (watched && watched.endsAt > Date.now()) timer = setTimeout(end, watched.endsAt - Date.now());
}

function end(): void {
  if (!watched) return;
  const late = Date.now() - watched.endsAt;
  if (late < 0) { wait(); return; } // 時計より少し早く呼ばれた
  if (late > LATE_MS) return;
  restEndStore.set(n => n + 1);
  try { navigator.vibrate?.([300, 120, 300, 120, 300]); } catch { /* iPhone は、振動に対応していない */ }
  if (settingsStore.get().sound) void beep(watched.endsAt);
  if (tabStore.get() !== 'log' || overlayStore.get().length) toast('レストが終わりました', { label: '記録へ', onClick: () => goTab('log') });
}

// ---------- 画面を消さない ----------

let lock: WakeLockSentinel | null = null;
let asking = false;
let touchedAt = 0;
let relax: ReturnType<typeof setTimeout> | undefined;

function wantsAwake(): boolean {
  const { sets, rest } = draftStore.get(), now = Date.now();
  return settingsStore.get().wakeLock && document.visibilityState === 'visible'
    && (now < (rest?.endsAt ?? 0) || (sets.length > 0 && now - touchedAt < AWAKE_MS));
}

async function keepAwake(): Promise<void> {
  clearTimeout(relax);
  if (!wantsAwake()) { void lock?.release().catch(() => {}); lock = null; return; }
  relax = setTimeout(() => { void keepAwake(); }, AWAKE_MS);
  if (lock || asking || !navigator.wakeLock) return;
  asking = true;
  try {
    const got = await navigator.wakeLock.request('screen');
    got.addEventListener('release', () => { if (lock === got) lock = null; }); // 画面を離れると、端末が外す
    lock = got;
  } catch { /* 電池が少ないときなど。なくても困らない */ } finally { asking = false; }
  if (!wantsAwake()) void keepAwake();
}

// ---------- つなぐ ----------

let watching = false;

/** 見張り始める（何度呼んでもよい） */
export function watchRest(): void {
  if (watching) return;
  watching = true;
  const { sets, rest } = draftStore.get();
  watched = rest;
  touchedAt = sets.at(-1)?.at ?? 0;
  draftStore.subscribe(() => {
    touchedAt = Date.now();
    if (draftStore.get().rest !== watched) { watched = draftStore.get().rest; wait(); }
    void keepAwake();
  });
  settingsStore.subscribe(() => { void keepAwake(); });
  document.addEventListener('click', readySound);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      wait(); // 離れている間、iPhone は時計を止める。今の時刻に合わせ直す
      if (audio) readySound();
    }
    void keepAwake();
  });
  wait();
  void keepAwake();
}
