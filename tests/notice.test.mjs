// 同期の知らせの出し方（src/notice.ts）。歯車の横のしるしだけにするか、画面の上に開いて出すか
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hasLater, isQuiet } from '../src/notice.ts';

const banner = (msg, ...labels) => ({ msg, actions: labels.map(label => ({ label, onclick() {} })) });

test('通信できないだけのときは、しるしだけにする（記録は端末に残っていて、つながったら自動で送るため）', () => {
  assert.equal(isQuiet(banner('通信できないため、送れていない変更が2件あります。この端末に残っていて、通信が戻ったら送ります。', 'もう一度送る')), true);
  assert.equal(isQuiet(banner('サーバーから読み込めませんでした。前に読み込んだ内容を表示しています。\nTypeError', 'もう一度読み込む')), true);
});

test('記録に関わること・選んでもらうことは、開いて出す', () => {
  for (const b of [
    banner('サーバーから読み込めませんでした。\nTypeError', 'もう一度読み込む'), // 端末にも何もない
    banner('まだサーバーから読み込めていないので、保存できません。', 'もう一度読み込む'),
    banner('この端末に保存できませんでした（容量がいっぱいかもしれません）。', '閉じる'),
    banner('別の端末の変更とぶつかったため、この端末の変更を保存していません。', 'サーバーの内容にする', 'この端末の内容で上書き'),
  ]) assert.equal(isQuiet(b), false, b.msg);
});

test('「あとで」「閉じる」がある知らせには、たたむボタンを足さない', () => {
  assert.equal(hasLater(banner('', 'サーバーに移す', 'あとで')), true);
  assert.equal(hasLater(banner('', '閉じる')), true);
  assert.equal(hasLater(banner('', 'サーバーの内容にする', 'この端末の内容で上書き')), false);
});

test('見分けに使う文の始まりは、src/sync.ts が出す文と合っている（文を変えたら、ここで気づく）', () => {
  const sync = readFileSync(new URL('../src/sync.ts', import.meta.url), 'utf8');
  assert.ok(sync.includes('`通信できないため、'));
  assert.ok(sync.includes("'サーバーから読み込めませんでした。前に読み込んだ内容を表示しています。'"));
});
