// Vite の設定。maney-app の vite.config.mjs と同じ作り。
// - 入口は src/main.tsx。まとめたファイルには指紋付きの名前を付ける。公開する一覧はビルド後に作る（scripts/finalize-sw.mjs）
// - index.html の manifest・アイコンには vite-ignore を付け、Vite に触らせない。ビルドのあとで、そのまま出力にコピーする
// - 3D の道具（three）は1つのかたまり（assets/avatar3d-*.js）にまとめる。大きいので、最初に読む JavaScript には入れない（下の checkChunks が見張る）
// - parts.html（部品の一覧）と demo.html（架空の記録で開くアプリ）は、npm run dev のときだけ開ける。公開するファイルには入らない
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { cpSync } from 'node:fs';
import { resolve } from 'node:path';

// Vite を通さず、そのまま公開するもの（old/ は、作り直す前の版。作り方は scripts/build-old.sh）
const STATIC_FILES = ['sw.js', 'manifest.json', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'old'];

// 手元で開くポート。ほかの作業フォルダと同時に動かすときは、GYM_PORT で変える
const port = Number(process.env.GYM_PORT || 8766);

function copyStaticFiles() {
  let outDir;
  return {
    name: 'copy-static-files',
    apply: 'build',
    configResolved(config) { outDir = resolve(config.root, config.build.outDir); },
    closeBundle() {
      for (const f of STATIC_FILES) cpSync(f, resolve(outDir, f), { recursive: true });
    },
  };
}

/** まとめ方の見張り: 3D の道具が最初に読む JavaScript に入ったとき・3D の道具がアプリのコードを読むとき・開発用のコードが入ったときは、ビルドを止める */
function checkChunks() {
  return {
    name: 'check-chunks',
    apply: 'build',
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter(f => f.type === 'chunk');
      const byName = new Map(chunks.map(c => [c.fileName, c]));
      const modules = c => Object.keys(c.modules);
      const first = new Set();
      const visit = name => {
        if (first.has(name) || !byName.has(name)) return;
        first.add(name);
        byName.get(name).imports.forEach(visit); // 静的な import だけ（import() はあとから読む）
      };
      chunks.filter(c => c.isEntry).forEach(c => visit(c.fileName));
      for (const c of chunks) {
        const three = modules(c).some(m => /[\\/]node_modules[\\/]three[\\/]/.test(m));
        if (three && first.has(c.fileName)) this.error(`3D の道具（three）が、最初に読む ${c.fileName} に入っています。src/avatar/・src/forms/ の three を使うファイルは、import() で読む`);
        if (three && !/^assets\/avatar3d-/.test(c.fileName)) this.error(`3D の道具（three）が ${c.fileName} に入っています（avatar3d に1つにまとめる）`);
        const own = three && c.imports.find(name => modules(byName.get(name)).some(m => /[\\/]src[\\/]/.test(m)));
        if (own) this.error(`3D の道具（three）が、アプリのコード（${own}）を読んでいます。アプリを直すたびに名前が変わり、端末に入れた大きいファイルを取り直すことになる`);
        const dev = modules(c).find(m => /[\\/]src[\\/]dev[\\/]/.test(m));
        if (dev) this.error(`開発用のコード（${dev}）が、公開する ${c.fileName} に入っています`);
      }
    },
  };
}

export default defineConfig({
  base: './', // GitHub Pages の /gymapp/ の下でも動くように、相対のパスにする
  appType: 'mpa', // 知らない場所には index.html ではなく 404 を返す（GitHub Pages と同じ）
  publicDir: false,
  assetsInclude: ['**/*.glb'], // 3D の体
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    minify: true,
    sourcemap: true, // エラーの場所を、元のコードに戻せるように（Service Worker は先読みしない）
    target: 'es2021',
    modulePreload: false, // Service Worker がビルドした全ファイルを先読みする
    chunkSizeWarningLimit: 1000, // 端末に入れておくので、分けても速くならない。大きくなりすぎたら気づけるように、少し上に置く（three は別に約 700KB）
    // 3D の体と静止画は、大きさによらずファイルのまま出す（Service Worker が別のキャッシュに入れる）
    assetsInlineLimit: file => (/\.(webp|glb)$/.test(file) ? false : undefined),
    rolldownOptions: {
      onLog(level, log, handler) {
        // Vite は「対象では使えない」と警告するだけでビルドを続けるので、ここで止める
        if (/Top-level await/.test(log.message)) throw new Error(`src/ でトップレベルの await は使わない: ${log.message}`);
        handler(level, log);
      },
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
        codeSplitting: { groups: [
          // three だけをまとめる。自分たちの 3D のコードは入れない（アプリの更新のたびに、大きいファイルを取り直さないように）
          { name: 'avatar3d', test: /[\\/]node_modules[\\/]three[\\/]/ },
          // React を分けておくと、どのファイルも使う小さな補助の関数が、アプリの入口ではなく別のファイルに出る。入口に入ると、three が入口を読む形になり、更新のたびに名前が変わる（checkChunks が見張る）
          { name: 'react', test: /[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/ },
          // 種目の動きは、どれも 1KB もないので、1つにまとめる（計算の部品は入れない。今日の画面の体も使うので）
          { name: 'moves', test: /[\\/]src[\\/]forms[\\/]moves[\\/]/, includeDependenciesRecursively: false },
        ] },
      },
    },
  },
  optimizeDeps: {
    // 開発サーバーが始めに調べる入口（書かないと、old/ や docs/ の HTML まで調べる）
    entries: ['index.html', 'parts.html', 'demo.html'],
    // あとから読む 3D の道具も、始めに用意しておく。使うときに見つけると、用意をやり直して画面が読み込み直しになる（まっさらな CI で、画面のテストが落ちる）
    include: ['three', 'three/examples/jsm/geometries/RoundedBoxGeometry.js', 'three/examples/jsm/loaders/GLTFLoader.js', 'three/examples/jsm/libs/meshopt_decoder.module.js'],
  },
  server: { host: '127.0.0.1', port, strictPort: true },
  preview: { host: '127.0.0.1', port, strictPort: true },
  plugins: [tailwindcss(), react(), checkChunks(), copyStaticFiles()],
});
