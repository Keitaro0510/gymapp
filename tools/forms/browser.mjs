// このフォルダのページを Vite で開き、画面なしのブラウザで見る。Chrome があればそれを、なければ Playwright の Chromium を使う
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const args = process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
export async function openTools() {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const server = await createServer({ root, logLevel: 'error', server: { port: 0, strictPort: false, hmr: false, watch: null } });
  await server.listen();
  const browser = await chromium.launch({ channel: 'chrome', args }).catch(() => chromium.launch({ args }));
  return { browser, url: name => `http://127.0.0.1:${server.httpServer.address().port}/tools/forms/${name}`, async close() { await browser.close(); await server.close(); } };
}
