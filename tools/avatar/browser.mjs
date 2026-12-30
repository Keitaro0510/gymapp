// 画面なしのブラウザを開く。Chrome があればそれを、なければ Playwright の Chromium を使う
import { chromium } from 'playwright';

const args = process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
export const openBrowser = () => chromium.launch({ channel: 'chrome', args }).catch(() => chromium.launch({ args }));
