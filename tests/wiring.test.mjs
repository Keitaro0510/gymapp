// 画面とコードのつなぎのテスト: index.html・マニフェスト・画面のコードの決まりごとを見張る（画面の動きは tests/screens/）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const html = read('index.html');
/** src/ の .ts と .tsx（開発用の src/dev/ は除く） */
const sources = readdirSync(new URL('src/', root), { recursive: true })
  .filter(f => /\.tsx?$/.test(f) && !f.startsWith('dev'))
  .map(f => ({ file: `src/${f}`, code: read(`src/${f}`) }));

test('モジュールの入口は src/main.tsx だけ', () => {
  assert.deepEqual([...html.matchAll(/<script type="module" src="([^"]+)"/g)].map(m => m[1]), ['src/main.tsx']);
});

test('起動しないときの備え: 前の版を開く・読み込み直すがあり、アプリの JavaScript より先に動く', () => {
  assert.match(html, /<a href="\.\/old\/">前の版を開く<\/a>/);
  assert.match(html, /onclick="location\.reload\(\)">読み込み直す</);
  assert.equal([...html.matchAll(/<script>/g)].length, 1, '直接書くスクリプトは、備えの1つだけ');
  assert.ok(html.indexOf('<script>') < html.indexOf('<script type="module"'));
  assert.match(read('src/app.tsx'), /window\.__started = true/, '起動できた印を付ける');
});

test('manifest とアイコンは、Vite に触らせない（名前が変わると、ホーム画面のアプリが壊れる）', () => {
  assert.match(html, /<link rel="manifest" href="manifest\.json" vite-ignore>/);
  assert.match(html, /<link rel="apple-touch-icon" href="icon-180\.png" vite-ignore>/);
  const icon = readFileSync(new URL('../icon-180.png', import.meta.url));
  assert.deepEqual([icon.readUInt32BE(16), icon.readUInt32BE(20), icon[25]], [180, 180, 2], '180×180 で、透明を持たない（iPhone は、透明な所を黒くぬる）');
  assert.match(read('vite.config.mjs'), /STATIC_FILES = \[.*'icon-180\.png'/, '公開するファイルに入れる');
});

test('地の色は「深い青」: theme-color・manifest・index.html・src/styles/app.css でそろえる', () => {
  const manifest = JSON.parse(read('manifest.json'));
  const color = '#04122e';
  assert.equal(manifest.theme_color, color);
  assert.equal(manifest.background_color, color);
  assert.equal(manifest.start_url, './index.html', '始まりの場所は変えない（ホーム画面に置いてあるアプリと同じ）');
  assert.ok(html.includes(`<meta name="theme-color" content="${color}">`));
  assert.ok(html.includes(`html { background: ${color};`));
  assert.ok(read('src/styles/app.css').includes(`--color-deep: ${color};`));
});

test('外のファイルを読み込まない（フォント・画像・解析）', () => {
  assert.doesNotMatch(html, /(?:src|href)="(?:https?:)?\/\//);
  assert.doesNotMatch(read('src/styles/app.css'), /url\(["']?https?:|@import ["']https?:/);
});

test('画面の中で alert・confirm・prompt を使わない（confirmDialog・toast を使う）', () => {
  for (const { file, code } of sources) assert.doesNotMatch(code, /(?<![\w.'])(?:window\.)?(?:alert|confirm|prompt)\(/, file);
});

test('.ts の import には拡張子がある（Node がそのまま読むため）', () => {
  for (const { file, code } of sources) {
    for (const [, from] of code.matchAll(/(?:from|import)\s*\(?'(\.{1,2}\/[^']+)'/g)) assert.match(from, /\.(ts|tsx|css|glb|webp|json)$/, `${file}: ${from}`);
  }
});

test('部品（src/react/index.ts）は、すべて README に使い方がある', () => {
  const readme = read('src/react/README.md');
  const names = [...read('src/react/index.ts').matchAll(/export \{ ([^}]+) \}/g)]
    .flatMap(m => m[1].split(',').map(s => s.trim())).filter(n => !n.startsWith('type '));
  assert.ok(names.length > 20);
  for (const n of names) assert.ok(readme.includes(`\`${n}`) || readme.includes(`<${n}`), `${n} の使い方が README にありません`);
});

test('画面ごとの CSS のクラス名が、ほかの画面とぶつからない（ある画面の .year が、別の画面の .year に当たらない）', () => {
  const files = readdirSync(new URL('../src/screens/', import.meta.url), { recursive: true }).filter(f => f.endsWith('.css'));
  const css = path => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const shared = new Set([...`${css('styles/app.css')}${css('charts/charts.css')}`.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m => m[1])); // 部品の名前。画面ごとに直してよい
  const used = new Map(); // クラス名 → { 使っているファイル, そのままの名前で書いているファイル }
  for (const file of files) {
    for (const [, list] of css(`screens/${file}`).matchAll(/([^{}]+)\{/g)) {
      if (list.trim().startsWith('@')) continue;
      for (const selector of list.split(',')) for (const part of selector.trim().split(/[\s>+~]+/)) {
        const names = [...part.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m => m[1]);
        for (const name of names) {
          const u = used.get(name) ?? { files: new Set(), bare: new Set() };
          u.files.add(file);
          if (names.length === 1 && selector.trim().startsWith(part)) u.bare.add(file); // 前に何も付けずに書いている
          used.set(name, u);
        }
      }
    }
  }
  const clash = [...used].filter(([name, u]) => !shared.has(name) && u.bare.size && u.files.size > 1).map(([name, u]) => `.${name}: ${[...u.files].join(' と ')}`);
  assert.deepEqual(clash, []);
});
