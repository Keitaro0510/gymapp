// アプリの部品を Vite で開き、画面なしのブラウザで見る。Chrome があればそれを、なければ Playwright の Chromium を使う。
// AVATAR_BROWSER=webkit で、Safari と同じ仕組みのブラウザ（先に npx playwright install webkit）
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from '@playwright/test';
import { createServer } from 'vite';

const args = process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

export async function openTools() {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const server = await createServer({ root, logLevel: 'error', server: { port: 0, strictPort: false, hmr: false, watch: null } });
  await server.listen();
  const browser = process.env.AVATAR_BROWSER === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args }).catch(() => chromium.launch({ args }));
  return {
    browser,
    /** tools/avatar/ の中のページの場所 */
    url: name => `http://127.0.0.1:${server.httpServer.address().port}/tools/avatar/${name}`,
    async close() { await browser.close(); await server.close(); },
  };
}
