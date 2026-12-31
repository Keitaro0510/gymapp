// 代表の姿勢を並べた絵を、リポジトリの外に書き出す。 node tools/avatar/bend.mjs <出力先.png> ['{"poses":["squat"],"yaws":[0,90],…}']
import { writeFileSync } from 'node:fs';
import { openTools } from './browser.mjs';

const [, , out, given] = process.argv, o = { poses: null, yaws: [20, 100, 200], width: 300, height: 400, pitch: 8, levels: {}, ...JSON.parse(given ?? '{}') };
const tools = await openTools(), page = await tools.browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: o.scale ?? 1 });
page.on('pageerror', e => console.log('[エラー]', e.message)); page.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404/.test(m.text())) console.log('[page]', m.text().slice(0, 700)); });
try {
  await page.goto(tools.url('bend.html')); await page.waitForSelector('body[data-ready]', { timeout: 20000 });
  const data = await page.evaluate(async o => {
    const shots = o.shots ?? (o.poses ?? Object.keys(POSES)).flatMap(pose => o.yaws.map(yaw => ({ pose, yaw, pitch: o.pitch, distance: o.distance, target: o.target })));
    return window.sheet(shots, { width: o.width, height: o.height, columns: o.columns ?? o.yaws.length * Math.max(1, Math.floor(6 / o.yaws.length)), levels: o.levels });
  }, o);
  writeFileSync(out, Buffer.from(data.split(',')[1], 'base64')); console.log(out, await page.evaluate(() => events));
} finally { await tools.close(); }
