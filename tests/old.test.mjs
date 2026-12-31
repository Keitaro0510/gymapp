// 前の版（old/）のテスト。新しい版の設定の「前の版を開く」から開く。
// old/ は、作り直す前の main（fd9fccb）を縮めてビルドした結果だけを置いたもの（作り方は scripts/build-old.sh）。
// 同じ端末の保存キー（gym:）と同じログインを使うので、どちらの版で記録しても同じ記録になる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MUSCLES } from '../src/muscles.ts';

const OLD = fileURLToPath(new URL('../old/', import.meta.url));
const html = () => readFileSync(join(OLD, 'index.html'), 'utf8');
const files = () => readdirSync(OLD, { recursive: true, withFileTypes: true })
  .filter(e => e.isFile()).map(e => join(e.parentPath, e.name).slice(OLD.length));
const scripts = () => files().filter(f => f.endsWith('.js')).map(f => readFileSync(join(OLD, f), 'utf8')).join('\n');

test('前の版は、自分の Service Worker を登録しない（登録すると、新しい版のキャッシュを消してしまう）', () => {
  assert.doesNotMatch(html(), /serviceWorker/);
  assert.doesNotMatch(scripts(), /serviceWorker/);
  assert.ok(!files().includes('sw.js'), 'sw.js を置かない');
});

test('前の版は、別のアプリとしてホーム画面に追加されない（manifest がない）', () => {
  assert.doesNotMatch(html(), /rel="manifest"/);
  assert.ok(!files().includes('manifest.json'));
});

test('見出しから、新しい版（1つ上）にもどれる', () => {
  const header = html().match(/<div class="header"[\s\S]*?<\/div>/)[0];
  assert.match(header, /<a [^>]*href="\.\.\/"[^>]*>新しい版にもどる<\/a>/);
});

test('「戻る」で画面が復元されたとき（pageshow の persisted）は、読み込み直す', () => {
  // 古いメモリのまま動くと、新しい版で保存した送信待ちを、次の保存で上書きして消してしまう
  assert.match(scripts(), /addEventListener\([`'"]pageshow[`'"],\s*\w+\s*=>\s*\{?\s*\w+\.persisted\s*&&\s*(?:window\.)?location\.reload\(\)/);
});

test('前の版も、今の部位を全部知っている（知らない部位は、前の版で部位を保存すると、黙って消える）', () => {
  for (const { label } of MUSCLES) assert.ok(scripts().includes(label), `「${label}」がない。src/muscles.ts を変えたら、bash scripts/build-old.sh で作り直す`);
});

test('ログインの流れは、新しい版と同じ（圏外で期限が切れていても、端末の記録で始められる）', () => {
  assert.match(scripts(), /ログインを更新できていません/, 'src/auth.ts・src/supa.ts を直したら、bash scripts/build-old.sh で作り直す');
});

test('読むファイルは、すべて old/ の中にある', () => {
  const refs = [...html().matchAll(/\b(?:src|href)="([^"]+)"/g)].map(m => m[1]).filter(url => url !== '../');
  assert.ok(refs.some(url => url.endsWith('.js')) && refs.some(url => url.endsWith('.css')));
  for (const url of refs) {
    assert.doesNotMatch(url, /^(?:https?:|\/|\.\.)/, `${url} は old/ の外`);
    assert.ok(existsSync(join(OLD, url)), `${url} が old/ にありません`);
  }
  // スクリプトの中から、あとで読むファイルもない（1つのファイルにまとまっている）
  assert.doesNotMatch(scripts(), /\bimport\s*\(/);
});

test('前の版は、新しい版と同じ保存キーとログインを使う（どちらで記録しても同じ記録になる）', () => {
  const js = scripts();
  for (const key of ['money-app-auth', 'gym:', 'gw_rest_sec']) assert.ok(js.includes(key), `${key} がありません`);
});
