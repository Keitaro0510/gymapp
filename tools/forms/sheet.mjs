// 種目の、始め・途中・終わりを、正面・横・見本の向きから並べた1枚の画像を作る（リポジトリの外に出す）。
//
//   node tools/forms/sheet.mjs bench-press                     # 3つの向き × u = 0, 0.5, 1
//   node tools/forms/sheet.mjs squat --us=0,0.25,0.5,0.75,1    # 細かく
//   node tools/forms/sheet.mjs squat --views=90,45/20          # 向き（yaw/pitch）を選ぶ
//   node tools/forms/sheet.mjs squat --look=handL --zoom=4     # 手・足などを大きく（src/forms/skeleton.ts の関節の名前）
//   node tools/forms/sheet.mjs squat --blind                   # 名前を伏せる
//   node tools/forms/sheet.mjs src/forms/moves/squat.ts        # ファイルで渡す（一覧 list/ に足す前の下書き）
//   node tools/forms/sheet.mjs --poses                         # 骨組みを確かめる姿勢
//   node tools/forms/sheet.mjs --gear                          # 器具を1つずつ（中身は gear-poses.ts。名前を渡すと、それだけ）
//   node tools/forms/sheet.mjs --gear=fit --us=0,1             # 体の入ったマシン（仮の姿勢）
//   --out=フォルダ（省くと、一時フォルダの forms-sheet）  --size=360x420（1こまの大きさ）  --zoom=1.5
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openTools } from '../avatar/browser.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2), ids = args.filter(a => !a.startsWith('--')).map(a => (a.endsWith('.ts') ? `/${relative(root, resolve(a))}` : a)), opt = Object.fromEntries(args.filter(a => a.startsWith('--')).map(a => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
if (!ids.length && !opt.poses && !opt.gear) { console.error('種目の id を渡してください（例: node tools/forms/sheet.mjs bench-press）'); process.exit(1); }
const [w, h] = (opt.size ?? (opt.gear ? '300x300' : opt.poses ? '250x330' : '360x400')).split('x').map(Number);
const NAMED = { 0: '正面', 90: '左から', 180: '後ろ', '-90': '右から' };
const views = opt.views ? opt.views.split(',').map(v => { const [yaw, pitch = 6] = v.split('/').map(Number); return { yaw, pitch, label: NAMED[yaw] ?? `${yaw}/${pitch}` }; })
  : opt.poses ? [{ yaw: 25, pitch: 8, label: '斜め' }, { yaw: 90, pitch: 4, label: '左から' }] : [{ yaw: 0, pitch: 6, label: '正面' }, { yaw: 90, pitch: 4, label: '左から' }, { yaw: 0, pitch: 0, label: '見本の向き' }];
const out = resolve(opt.out ?? join(tmpdir(), 'forms-sheet'));
mkdirSync(out, { recursive: true });
const tools = await openTools();
try {
  const page = await tools.browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 1 }), errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.goto(tools.url('../forms/page.html'));
  await page.waitForFunction(() => 'renderSheet' in window, null, { timeout: 30_000 }).catch(e => { throw new Error([...errors, e.message].join('\n')); });
  const png = await page.evaluate(o => window.renderSheet(o), { ids, us: (opt.us ?? '0,0.5,1').split(',').map(Number), views, poses: Boolean(opt.poses), gear: opt.gear ?? false, blind: Boolean(opt.blind), zoom: Number(opt.zoom ?? 1), look: opt.look, w, h, ...(opt.columns ? { columns: Number(opt.columns) } : {}) });
  const file = join(out, `${opt.name ?? (ids.map(id => basename(id, '.ts')).join('_') || (opt.gear ? 'gear' : 'poses'))}.png`);
  writeFileSync(file, Buffer.from(png.split(',')[1], 'base64'));
  console.log(file);
  if (errors.length) { console.error([...new Set(errors)].slice(0, 5).join('\n')); process.exitCode = 1; }
} finally { await tools.close(); }
