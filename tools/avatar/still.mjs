// 静止画の体（src/avatar/still/）を作り直す。体のデータや見た目（body.ts・stage.ts）を変えたら、もう一度動かす。
//   node tools/avatar/still.mjs
// Chrome（なければ Playwright の Chromium）を画面なしで開き、アプリと同じ3Dの体を描いて書き出す。合計が 500KB を超えたら失敗にする
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { openBrowser } from './browser.mjs';

const LIMIT = 500 * 1024;
const root = fileURLToPath(new URL('../../', import.meta.url)), out = fileURLToPath(new URL('../../src/avatar/still/', import.meta.url));
const server = await createServer({ root, logLevel: 'error', server: { port: 0, strictPort: false, hmr: false, watch: null } });
await server.listen();
const browser = await openBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 700, height: 1500 }, deviceScaleFactor: 2 });
  let wrong = null;
  page.on('pageerror', e => { wrong ??= e; });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tools/avatar/still.html`);
  await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 60000 });
  const { files, sides, curves } = await page.evaluate(() => window.makeStills());
  if (wrong) throw wrong;

  await mkdir(out, { recursive: true });
  for (const name of await readdir(out)) if (name.endsWith('.webp')) await rm(out + name);
  let total = 0;
  for (const [name, data] of Object.entries(files)) { const bytes = Buffer.from(data, 'base64'); total += bytes.length; await writeFile(`${out}still-${name}.webp`, bytes); }

  const line = v => JSON.stringify(v).replace(/"(\w+)":/g, '$1: ').replaceAll('"', "'").replaceAll(',', ', ');
  const side = s => `{
    base: ${line(s.base)}, dim: ${line(s.dim)},
    outline: '${s.outline}',
    muscles: {
${Object.entries(s.muscles).map(([m, v]) => `      ${m}: { left: ${line(v.left)}, right: ${line(v.right)}, warm: ${line(v.warm)}, hot: ${line(v.hot)}, cool: ${line(v.cool)},
        path: '${v.path}' },`).join('\n')}
    },
  }`;
  await writeFile(`${out}data.ts`, `// tools/avatar/still.mjs が書き出したもの。手で直さない
import type { Muscle } from '../../muscles.ts';
import type { Side } from '../avatar.ts';

/** 枠（frame.ts の FRAME）に対する、左・上・幅・高さ（%） */
export type Box = readonly number[];
/** 枠の中の点（FRAME の単位） */
export type Spot = readonly number[];
export interface StillMuscle { left: Spot; right: Spot; warm: Box; hot: Box; cool: Box; path: string }
export interface StillSide { base: Box; dim: Box; outline: string; muscles: Partial<Record<Muscle, StillMuscle>> }

export const stillUrl = (name: string): string => new URL(\`./still-\${name}.webp?no-inline\`, import.meta.url).href;

/** 部位の濃さ 0・0.1・…・1 のときの、層の opacity（3Dの見え方に合わせたもの） */
export const CURVES = ${line(curves)};

export const STILL: Record<Side, StillSide> = {
  front: ${side(sides.front)},
  back: ${side(sides.back)},
};
`);
  const count = Object.keys(files).length;
  console.log(`静止画 ${count}枚・${Math.round(total / 1024)}KB（${total} バイト）`);
  if (total > LIMIT) { console.error(`合計が ${LIMIT / 1024}KB を超えています`); process.exitCode = 1; }
} finally {
  await browser.close();
  await server.close();
}
