// 種目の、始め・途中・終わりを、正面・横・見本の向きから並べた1枚の画像を作る（リポジトリの外に出す）。
//
//   node tools/forms/sheet.mjs bench-press                     # 3つの向き × u = 0, 0.5, 1
//   node tools/forms/sheet.mjs squat --us=0,0.25,0.5,0.75,1    # 細かく
//   node tools/forms/sheet.mjs squat --views=90,45/20          # 向き（yaw/pitch）を選ぶ
//   node tools/forms/sheet.mjs squat --blind                   # 名前を伏せる
//   node tools/forms/sheet.mjs --poses                         # 骨組みを確かめる姿勢
//   --out=フォルダ（省くと、一時フォルダの forms-sheet）  --size=360x420（1こまの大きさ）  --zoom=1.5
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { openTools } from './browser.mjs';

const args = process.argv.slice(2), ids = args.filter(a => !a.startsWith('--')), opt = Object.fromEntries(args.filter(a => a.startsWith('--')).map(a => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
if (!ids.length && !opt.poses) { console.error('種目の id を渡してください（例: node tools/forms/sheet.mjs bench-press）'); process.exit(1); }
const [w, h] = (opt.size ?? (opt.poses ? '250x330' : '360x400')).split('x').map(Number);
const NAMED = { 0: '正面', 90: '左から', 180: '後ろ', '-90': '右から' };
const views = opt.views ? opt.views.split(',').map(v => { const [yaw, pitch = 6] = v.split('/').map(Number); return { yaw, pitch, label: NAMED[yaw] ?? `${yaw}/${pitch}` }; })
  : opt.poses ? [{ yaw: 25, pitch: 8, label: '斜め' }, { yaw: 90, pitch: 4, label: '左から' }] : [{ yaw: 0, pitch: 6, label: '正面' }, { yaw: 90, pitch: 4, label: '左から' }, { yaw: 0, pitch: 0, label: '見本の向き' }];
const out = resolve(opt.out ?? join(tmpdir(), 'forms-sheet'));
mkdirSync(out, { recursive: true });
const tools = await openTools();
try {
  const page = await tools.browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 }), errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 300)); });
  await page.goto(tools.url('page.html'));
  await page.waitForFunction(() => 'renderSheet' in window, null, { timeout: 30_000 });
  const size = await page.evaluate(o => window.renderSheet(o), { ids, us: (opt.us ?? '0,0.5,1').split(',').map(Number), views, poses: Boolean(opt.poses), blind: Boolean(opt.blind), w, h, ...(opt.zoom ? { zoom: Number(opt.zoom) } : {}), ...(opt.columns ? { columns: Number(opt.columns) } : {}) });
  await page.setViewportSize(size);
  const file = join(out, `${opt.name ?? (opt.poses ? 'poses' : ids.join('_'))}.png`);
  await page.screenshot({ path: file });
  console.log(file);
  if (errors.length) { console.error([...new Set(errors)].slice(0, 5).join('\n')); process.exitCode = 1; }
} finally { await tools.close(); }
