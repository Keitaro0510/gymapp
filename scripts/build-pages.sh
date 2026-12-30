#!/usr/bin/env bash
# GitHub Pages に出すファイルを Vite でビルドし、sw.js の先読み一覧と版を作る。
# 公開の手順（.github/workflows/deploy.yml）と、PR のテスト（.github/workflows/test.yml）が使う。先に npm ci（または npm install）しておく。
#
#   bash scripts/build-pages.sh          # _site にビルドする。最後に版の名前（gymapp-1a2b3c4d5e6f など）を出す
#   bash scripts/build-pages.sh 出す先    # ビルドする場所を変える
set -euo pipefail

cd "$(dirname "$0")/.."
OUT="${1:-_site}"

rm -rf "$OUT"
mkdir -p "$OUT"

npx vite build --outDir "$OUT" --emptyOutDir --logLevel warn >&2

fail() { echo "$1" >&2; exit 1; }
grep -q '<script type="module"' "$OUT/index.html" || fail "index.html にアプリのモジュールがありません"
grep -q 'rel="manifest" href="manifest.json"' "$OUT/index.html" || fail "index.html の manifest の場所が変わっています（vite-ignore を確かめる）"
grep -q 'rel="stylesheet"[^>]* href="./assets/[^"]*\.css"' "$OUT/index.html" || fail "index.html に見た目（assets/*.css）がありません"
grep -q 'href="./old/"' "$OUT/index.html" || fail "index.html に、起動しないときの「前の版を開く」がありません"
[ -f "$OUT/old/index.html" ] || fail "前の版（old/）がありません"
[ ! -e "$OUT/parts.html" ] && [ ! -e "$OUT/demo.html" ] || fail "開発用の画面が、公開するファイルに入っています"

node scripts/finalize-sw.mjs "$OUT"
