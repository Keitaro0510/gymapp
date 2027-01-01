// 速く2回押したときの2回目を、入れ替わって出てきた別のものに当てない。
// 画面やシートが開く・閉じると、同じ所にすぐ別のボタンが来る（数字の入力の「決定」の下の「消す」・「メニューから外す」の下の「このメニューで始める」・下のタブなど）。
// ボタンごとに止めると抜けが出るので、アプリの枠（src/app.tsx）で1回だけ見張る

/** この時間の中に、この近さを押したら、2回目とみなす */
const TWICE_MS = 400, SAME_PX = 30;
const BUTTONS = 'button, a, input, select, textarea, label, [role="button"], [role="slider"]';

export interface Tap { at: number; x: number; y: number; target: unknown; /** ボタンなど、押すと決まるもの */ button: boolean }

/**
 * この押しは、速く2回押したうちの2回目で、1回目とは別のものに当たったか。
 * - under は、1回目の所にいまあるもの。1回目のものがまだそこにあれば、となりを続けて押しただけなので、止めない
 * - どちらもボタンでなければ、止めない（ふり返りは、画面のどこを押しても進む。速くめくれるように）
 */
export function isStrayTap(first: Tap | null, tap: Tap, under: unknown): boolean {
  return first !== null && tap.at - first.at < TWICE_MS && Math.hypot(tap.x - first.x, tap.y - first.y) < SAME_PX
    && (first.button || tap.button) && tap.target !== first.target && under !== first.target;
}

const buttonAt = (el: EventTarget | null): Element | null => (el instanceof Element ? el.closest(BUTTONS) : null);

/** 見張りを始める。返したものを呼ぶと、やめる */
export function watchSecondTap(win: Window): () => void {
  let first: Tap | null = null;
  const onClick = (e: MouseEvent): void => {
    if (e.detail === 0) return; // キーボード・読み上げの「押す」
    const button = buttonAt(e.target), tap: Tap = { at: e.timeStamp, x: e.clientX, y: e.clientY, target: button ?? e.target, button: button !== null };
    const under = first && win.document.elementFromPoint(first.x, first.y);
    if (!first || !isStrayTap(first, tap, buttonAt(under) ?? under)) { first = tap; return; }
    first = { ...first, at: tap.at }; // 3回目も、続けて押している間は受けない
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  win.addEventListener('click', onClick, true);
  return () => win.removeEventListener('click', onClick, true);
}
