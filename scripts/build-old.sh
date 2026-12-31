#!/usr/bin/env bash
# 前の版（old/）を作る。作り直す前の main（fd9fccb）のコードを、別の一時フォルダに出してビルドし、結果だけを old/ に置く。
# ふだんは動かさない（old/ はコミットしてある）。前の版を直すときだけ使う。
#
#   bash scripts/build-old.sh
#
# 変えるのは7つだけ:
# - Service Worker を登録しない（前の版の sw.js は、ほかの名前のキャッシュを全部消すので、新しい版のキャッシュが消えてしまう）
# - 「戻る」で画面が復元されたとき（pageshow の persisted）は、読み込み直す（古いメモリのまま動いて、新しい版の送信待ちを上書きしないように）
# - ログインの流れ（src/auth.ts・src/supa.ts）は、今のものを使う（圏外で、ログインの期限が切れていても、端末の記録で始められるように）
# - 部位の一覧と、そのまとめ方・絵（src/muscles.ts・src/load.ts・src/body-svg.ts）も、今のものを使う（知らない部位があると、前の版で部位を保存したときに、その部位が黙って消える）
# - manifest を読まない（別のアプリとしてホーム画面に追加されないように）
# - 見出しに「新しい版にもどる」（../）を足す
# - JavaScript を縮める
set -euo pipefail

cd "$(dirname "$0")/.."
COMMIT=fd9fccb
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

git archive "$COMMIT" | tar -x -C "$WORK"
cp src/auth.ts src/supa.ts src/muscles.ts src/load.ts src/body-svg.ts "$WORK/src/"

node - "$WORK" <<'NODE'
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const work = process.argv[2];

// 1か所だけにある文字を置き換える（見つからない・2か所以上なら、止める）
function replace(file, from, to) {
  const path = join(work, file);
  const text = readFileSync(path, 'utf8');
  if (text.split(from).length !== 2) throw new Error(`${file} に、置き換える所が1つではありません: ${from.slice(0, 40)}`);
  writeFileSync(path, text.replace(from, () => to));
}

replace('src/main.ts', `
// ── Service Worker ──
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js');
}
`, `
// 「戻る」で画面が復元されたとき（メモリが前のまま）は、読み込み直す。新しい版で保存した送信待ちを、上書きして消さないように
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
`);
replace('index.html', `<!-- vite-ignore: Vite に触らせない（名前に指紋を付けられると、ホーム画面のアプリが壊れる） -->
<link rel="manifest" href="manifest.json" vite-ignore>
`, '');
replace('index.html', `<div class="header">
  <h1>💪 筋トレ記録</h1>
</div>`, `<div class="header" style="display:flex;align-items:center;justify-content:space-between;gap:12px">
  <h1>💪 筋トレ記録</h1>
  <a href="../" style="flex-shrink:0;display:flex;align-items:center;min-height:44px;margin:-12px -8px;padding:0 8px;font-size:15px;font-weight:600;color:var(--accent-text)">新しい版にもどる</a>
</div>`);
replace('vite.config.mjs', `['css', 'sw.js', 'manifest.json', 'icon-192.png', 'icon-512.png']`, `['css', 'icon-192.png']`);
replace('vite.config.mjs', 'minify: false', 'minify: true');
NODE

(cd "$WORK" && npm ci --silent --no-audit --no-fund && npx vite build --outDir out --emptyOutDir --logLevel warn)

rm -rf old
mv "$WORK/out" old
find old -type f | sort
