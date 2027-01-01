// Vite が出したファイルを列挙して、公開用の Service Worker（sw.js）に、版と3つの一覧を入れる。
// - ASSETS: 新しい版。入れるときに全部先読みする
// - HEAVY: 3D の体・静止画の体。使ったときに入れて、版が変わっても取り直さない
// - OLD: 前の版（old/）。有効になったあとに裏で入れる
// ソースマップ（.map）は、開発の道具が使うだけなので、どれにも入れない
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const CACHE_LINE = "const CACHE_NAME = 'gymapp-dev';";
const OLD_CACHE_LINE = "const OLD_CACHE = 'gymapp-old';";
const HEAVY_FILE = /^assets\/(?:avatar3d-[^/]+\.js|(?:form-)?body-[^/]+\.glb|still-[^/]+\.webp)$/;

async function filesUnder(root, dir = root) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await filesUnder(root, path));
    else if (entry.isFile()) files.push(relative(root, path).split(sep).join('/'));
    else throw new Error(`公開する場所に通常のファイル以外があります: ${path}`);
  }
  return files.sort();
}

/** ファイルの名前と中身の指紋 */
async function digest(root, files, seed = '') {
  const hash = createHash('sha256').update(seed);
  for (const file of files) {
    const bytes = await readFile(join(root, file));
    hash.update(`\0${file}\0${bytes.length}\0`).update(bytes);
  }
  return hash.digest('hex').slice(0, 12);
}

/** sw.js の、1つだけある行を置き換える */
function swapLine(text, line, to) {
  if (text.split(line).length !== 2) throw new Error(`sw.js の版の差し込み場所が1つではありません: ${line}`);
  return text.replace(line, () => to);
}

function swapList(text, name, urls) {
  const blocks = [...text.matchAll(new RegExp(`const ${name} = \\[[\\s\\S]*?\\];`, 'g'))];
  if (blocks.length !== 1) throw new Error(`sw.js の ${name} が1つではありません`);
  return text.replace(blocks[0][0], () => `const ${name} = ${JSON.stringify(urls, null, 2)};`);
}

export async function finalizeServiceWorker(outDir) {
  const root = resolve(outDir);
  const swPath = join(root, 'sw.js');
  const template = await readFile(swPath, 'utf8');
  const files = (await filesUnder(root)).filter(path => path !== 'sw.js' && !path.endsWith('.map'));

  // index.html が読むファイルが、そろっているか
  const available = new Set(files);
  if (!available.has('index.html')) throw new Error('公開する index.html がありません');
  const html = await readFile(join(root, 'index.html'), 'utf8');
  if (!/<script\s+[^>]*type="module"[^>]*src="[^"]+"/.test(html)) throw new Error('index.html にアプリのモジュールがありません');
  const refs = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map(match => match[1])
    .filter(url => !/^(?:https?:|data:|#)/.test(url))
    .map(url => url.replace(/^\.\//, '').split(/[?#]/, 1)[0])
    .map(url => (url.endsWith('/') ? `${url}index.html` : url));
  for (const file of refs) {
    if (!available.has(file)) throw new Error(`index.html が読む ${file} が公開するファイルにありません`);
    if (HEAVY_FILE.test(file)) throw new Error(`index.html が ${file} を、最初に読もうとしています（3D は、使うときに読む）`);
  }
  for (const [, file] of template.match(/const ASSETS = \[[\s\S]*?\];/)?.[0].matchAll(/['"]\.\/([^'"]+)['"]/g) ?? []) {
    if (!available.has(file)) throw new Error(`sw.js の ASSETS にある ${file} が公開するファイルにありません`);
  }

  const url = file => `./${file}`;
  const oldFiles = files.filter(file => file.startsWith('old/'));
  const heavy = files.filter(file => HEAVY_FILE.test(file)).map(url);
  const old = oldFiles.length ? ['./old/', ...oldFiles.map(url)] : [];
  const assets = ['./', ...files.filter(file => !file.startsWith('old/') && !HEAVY_FILE.test(file)).map(url)];

  // 名前・中身・Service Worker の元を含める。同じ成果物なら同じ版になる
  const version = `gymapp-${await digest(root, files, template)}`;
  let output = swapLine(template, CACHE_LINE, `const CACHE_NAME = '${version}';`);
  output = swapLine(output, OLD_CACHE_LINE, `const OLD_CACHE = 'gymapp-old-${await digest(root, oldFiles)}';`);
  output = swapList(output, 'ASSETS', assets);
  output = swapList(output, 'HEAVY', heavy);
  output = swapList(output, 'OLD', old);
  await writeFile(swPath, output);
  return { version, assets, heavy, old };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const { version } = await finalizeServiceWorker(process.argv[2] || '_site');
    process.stdout.write(`${version}\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
