// 画面の移動（src/navigation.ts）。タブ・重ねて開く画面・「戻る」（端からの戻る動作・戻るボタン）
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { closeOverlay, closeOverlayOf, goTab, openOverlay, overlayStore, pushLayer, resetNavigation, startHistory, tabStore, topStore } from '../src/navigation.ts';

const kinds = () => overlayStore.get().map(o => o.kind);
const wait = (ms = 5) => new Promise(r => setTimeout(r, ms));

/** ブラウザの history の代わり。go() は、本物と同じように、あとから popstate で届く */
function fakeWindow({ state = null, lost = false } = {}) {
  const win = new EventTarget();
  let entries = [state], index = 0;
  win.lost = lost; // true の間は、go() をしても popstate が届かない
  win.document = { documentElement: { toggleAttribute() {} } };
  const move = delta => {
    const next = index + delta;
    if (next < 0 || next >= entries.length) return;
    index = next;
    win.dispatchEvent(Object.assign(new Event('popstate'), { state: entries[index] }));
  };
  win.history = {
    get state() { return entries[index]; },
    get length() { return entries.length; },
    pushState(s) { entries = [...entries.slice(0, index + 1), s]; index++; },
    replaceState(s) { entries[index] = s; },
    go(delta) { if (!win.lost) setTimeout(() => move(delta), 1); },
  };
  /** 人が「戻る」「進む」を押す */
  win.back = () => move(-1);
  win.forward = () => move(1);
  Object.defineProperty(win, 'depth', { get: () => index });
  return win;
}

beforeEach(() => resetNavigation());

test('最初は「今日」のタブで、何も重なっていない', () => {
  assert.equal(tabStore.get(), 'today');
  assert.deepEqual(overlayStore.get(), []);
});

test('goTab: タブを変えると、重ねた画面をすべて閉じて、一番上から見せる', () => {
  openOverlay({ kind: 'settings' });
  openOverlay({ kind: 'exercise', id: 'e1' });
  const top = topStore.get();
  goTab('log');
  assert.equal(tabStore.get(), 'log');
  assert.deepEqual(overlayStore.get(), []);
  assert.equal(topStore.get(), top + 1);
  goTab('log');
  assert.equal(topStore.get(), top + 2, '同じタブを押しても、上にもどる');
});

test('openOverlay: 上に重なり、closeOverlay でいちばん上から閉じる。何もなければ何もしない', () => {
  openOverlay({ kind: 'settings' });
  openOverlay({ kind: 'exercises' });
  openOverlay({ kind: 'form', ex: 'ベンチプレス' });
  assert.deepEqual(kinds(), ['settings', 'exercises', 'form']);
  closeOverlay();
  assert.deepEqual(kinds(), ['settings', 'exercises']);
  closeOverlay();
  closeOverlay();
  closeOverlay();
  assert.deepEqual(kinds(), []);
});

test('openOverlay: 二度押しで同じ画面が2枚重ならない。中身が違えば重なる', () => {
  openOverlay({ kind: 'exercise', id: 'e1' });
  openOverlay({ kind: 'exercise', id: 'e1' });
  assert.equal(overlayStore.get().length, 1);
  openOverlay({ kind: 'exercise', id: 'e2' });
  assert.equal(overlayStore.get().length, 2);
});

test('closeOverlayOf: その画面と、上に重なったものを閉じる。二重に呼んでも、ほかを閉じない', () => {
  openOverlay({ kind: 'settings' });
  openOverlay({ kind: 'exercises' });
  openOverlay({ kind: 'exercise', id: 'e1' });
  const ex = overlayStore.get()[1];
  closeOverlayOf(ex);
  assert.deepEqual(kinds(), ['settings']);
  closeOverlayOf(ex);
  assert.deepEqual(kinds(), ['settings']);
});

test('「戻る」で、いちばん上の画面が1つずつ閉じる', async () => {
  const win = fakeWindow();
  startHistory(win);
  openOverlay({ kind: 'settings' });
  openOverlay({ kind: 'exercises' });
  await wait();
  assert.equal(win.depth, 2);
  win.back();
  await wait();
  assert.deepEqual(kinds(), ['settings']);
  win.back();
  await wait();
  assert.deepEqual(kinds(), []);
  assert.equal(win.depth, 0);
});

test('ボタンで閉じたときも、履歴が1つもどる（「戻る」を空振りさせない）', async () => {
  const win = fakeWindow();
  startHistory(win);
  for (let i = 0; i < 3; i++) {
    openOverlay({ kind: 'settings' });
    await wait();
    closeOverlay();
    await wait();
  }
  assert.equal(win.depth, 0);
  assert.equal(win.history.length, 2, '開いて閉じるたびに、履歴が伸びない');
});

test('閉じてすぐ別の画面を開いても、履歴の深さと重なりの数がそろう', async () => {
  const win = fakeWindow();
  startHistory(win);
  openOverlay({ kind: 'menu' });
  closeOverlay();
  openOverlay({ kind: 'exercises' });
  await wait(20);
  assert.deepEqual(kinds(), ['exercises']);
  assert.equal(win.depth, 1);
  win.back();
  await wait();
  assert.deepEqual(kinds(), []);
});

test('まとめて閉じたとき（タブの切り替え）は、その分だけ履歴をもどす', async () => {
  const win = fakeWindow();
  startHistory(win);
  openOverlay({ kind: 'settings' });
  openOverlay({ kind: 'exercises' });
  openOverlay({ kind: 'exercise', id: 'e1' });
  goTab('calendar');
  await wait(20);
  assert.equal(win.depth, 0);
  assert.equal(tabStore.get(), 'calendar');
});

test('「進む」では、閉じた画面は開かない。履歴の深さは、重なりの数にもどる', async () => {
  const win = fakeWindow();
  startHistory(win);
  openOverlay({ kind: 'settings' });
  win.back();
  await wait();
  win.forward();
  await wait(20);
  assert.deepEqual(kinds(), []);
  assert.equal(win.depth, 0);
});

test('pushLayer: 画面の中だけで開くもの（シート・確かめの画面）も、「戻る」で先に閉じる', async () => {
  const win = fakeWindow();
  startHistory(win);
  openOverlay({ kind: 'settings' });
  let closed = 0;
  const remove = pushLayer(() => { closed++; remove(); });
  await wait();
  assert.equal(win.depth, 2);
  win.back();
  await wait();
  assert.equal(closed, 1);
  assert.deepEqual(kinds(), ['settings']);
  remove(); // 二重に呼んでも、ほかを閉じない
  await wait();
  assert.equal(win.depth, 1);
  assert.deepEqual(kinds(), ['settings']);
});

test('pushLayer: 「戻る」で閉じなかったとき（確かめの画面を出したなど）は、履歴を積み直して、次の「戻る」も受ける', async () => {
  const win = fakeWindow();
  startHistory(win);
  let asked = 0;
  const remove = pushLayer(() => { asked++; });
  await wait();
  win.back();
  await wait();
  assert.equal(asked, 1);
  assert.equal(win.depth, 1, '積み直す');
  win.back();
  await wait();
  assert.equal(asked, 2);
  remove();
  await wait();
  assert.equal(win.depth, 0);
});

test('重ねた画面を閉じると、その中で開いていたシートの分も片付く', async () => {
  const win = fakeWindow();
  startHistory(win);
  openOverlay({ kind: 'exercise', id: 'e1' });
  const remove = pushLayer(() => {});
  await wait();
  closeOverlay();
  await wait(20);
  assert.deepEqual(kinds(), []);
  assert.equal(win.depth, 0);
  remove();
  await wait();
  assert.equal(win.depth, 0);
});

test('同じタブを開き直すと、画面の中で開いていたシートに、閉じるように伝える。ほかのタブに移るときは、画面ごと片付くので伝えない', () => {
  let closed = 0;
  const remove = pushLayer(() => { closed++; remove(); });
  goTab('today');
  assert.equal(closed, 1);
  const remove2 = pushLayer(() => { closed++; });
  goTab('log');
  assert.equal(closed, 1);
  remove2();
});

test('開いたまま読み込み直したあとは、履歴の深さを0にもどす（最初の「戻る」が空振りしない）', async () => {
  const win = fakeWindow();
  win.history.pushState({ gymDepth: 1 });
  win.history.pushState({ gymDepth: 2 });
  startHistory(win);
  await wait(20);
  assert.equal(win.depth, 0);
  openOverlay({ kind: 'settings' });
  await wait();
  assert.equal(win.depth, 1);
});

test('popstate が届かなくても、しばらくしたら元にもどり、画面は開ける', async () => {
  const win = fakeWindow();
  startHistory(win, { giveUpMs: 20 });
  openOverlay({ kind: 'settings' });
  win.lost = true;
  closeOverlay();
  await wait(5);
  win.lost = false;
  openOverlay({ kind: 'exercises' });
  await wait(60);
  assert.deepEqual(kinds(), ['exercises']);
  assert.equal(win.depth, 1);
});

test('履歴に積めないとき（回数の上限など）も、画面は開いて、ボタンで閉じられる', () => {
  const win = fakeWindow();
  win.history.pushState = () => { throw new Error('SecurityError'); };
  startHistory(win);
  openOverlay({ kind: 'settings' });
  assert.deepEqual(kinds(), ['settings']);
  closeOverlay();
  assert.deepEqual(kinds(), []);
});
