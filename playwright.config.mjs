// 画面のテスト（npm run test:screens）。架空の記録と、偽の Supabase で、アプリを本物のブラウザで動かす。
// - 本物の Supabase には通信しない: 外への通信はすべて tests/screens/app.mjs が受け、知らない通信が1つでもあれば失敗にする。
//   念のため、ブラウザの側でも、手元（127.0.0.1）のほかの住所には、つながらないようにしてある
// - 動かす場所は2つ。site: 公開と同じ形のビルド。dev: 開発サーバー（部品の一覧と、アプリの中の関数を直接呼ぶテスト）
// - CI の機械には GPU がなく、3D の体は静止画になる（src/avatar/stage.ts の isSoftware）。手元で同じ条件にするときは SCREENS_GPU=off
// - 1つだけ動かすときは npm run test:screens -- shell。ほかの作業フォルダと同時に動かすときは SCREENS_PORT を変える（開発サーバーは、その 1000 上を使う）
import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.SCREENS_PORT || 8795);
const DEV_PORT = PORT + 1000;
const ci = Boolean(process.env.CI);
const site = `test-results/site-${PORT}`;

// 見本の記録は、テストを動かす側（Node）の時刻で作る。ブラウザ（日本時間）とずれないように、時計をそろえる（CI の機械は UTC）
process.env.TZ = 'Asia/Tokyo';

export default defineConfig({
  testDir: 'tests/screens',
  testMatch: '*.spec.mjs',
  outputDir: `test-results/screens-${PORT}`,
  fullyParallel: true,
  workers: ci ? 3 : 4,
  forbidOnly: ci,
  retries: ci ? 2 : 0,
  timeout: ci ? 60_000 : 30_000, // CI の機械は、手元よりずっと遅い（画面を CPU だけで描く）
  expect: { timeout: ci ? 15_000 : 5_000 },
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}/`,
    channel: ci ? undefined : 'chrome', // 手元は、入っている Google Chrome を使う
    launchOptions: { args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', ...(process.env.SCREENS_GPU === 'off' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])] },
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    serviceWorkers: 'block', // Service Worker のテストだけ、許す
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'site', testIgnore: '*.dev.spec.mjs' },
    { name: 'dev', testMatch: '*.dev.spec.mjs', use: { baseURL: `http://127.0.0.1:${DEV_PORT}/` } },
  ],
  webServer: [
    {
      command: `bash scripts/build-pages.sh ${site} && npx vite preview --outDir ${site} --port ${PORT} --strictPort`,
      url: `http://127.0.0.1:${PORT}/`, reuseExistingServer: false, timeout: 180_000, stdout: 'ignore',
    },
    { command: `npx vite --port ${DEV_PORT} --strictPort`, url: `http://127.0.0.1:${DEV_PORT}/parts.html`, reuseExistingServer: false, timeout: 60_000, stdout: 'ignore', stderr: 'ignore' },
  ],
});
