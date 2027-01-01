// 静止画の体を書き出すページの中身。tools/avatar/still.mjs が開いて makeStills() を呼ぶ。
// アプリの3Dと同じ体・同じカメラ・同じ材質で描き、「灯す前」と「灯したあと」の差だけを、透明な層にする。
// 層を濃さ1で重ねると、灯したあとの絵になる。濃さは CSS の opacity で変える（src/avatar/avatar-still.tsx）
import { FrontSide, ShaderMaterial } from 'three';
import { aim, createAvatar } from '../../src/avatar/avatar.ts';
import type { Side } from '../../src/avatar/avatar.ts';
import { REGIONS, createBody, loadParts } from '../../src/avatar/body.ts';
import type { Palette } from '../../src/avatar/body.ts';
import { FRAME } from '../../src/avatar/frame.ts';
import { SPINE_GLSL } from '../../src/avatar/spine.ts';
import { createStage } from '../../src/avatar/stage.ts';
import type { Levels } from '../../src/coach/types.ts';
import type { Muscle } from '../../src/muscles.ts';

const { width: W, height: H } = FRAME;
const BACK = [15, 60, 145];  // 差を取るときの、画面の背景の色
const WARM = 0.55;           // 熱の層は2枚: ここまでの赤み（warm）と、その上の明るい光（hot）
const LIGHT = 0.67;          // 光の層の縮め方（土台に対して）
const DARK = [0, 8, 40];     // 回復の表示のとき、体を沈める色

const box = document.getElementById('stage')!;
box.style.cssText = `width:${W / devicePixelRatio}px;height:${H / devicePixelRatio}px`;
const body = createBody(await loadParts());
const stage = createStage(box, { lost() { throw new Error('WebGL2 が使えない'); }, frame: () => false, resized(w, h) { aim(stage.camera, body.bounds, w, h); } });
stage.setBody(body);

/** 1枚描いて、上の行から並べた RGBA（乗算済み）を返す */
function shoot(side: Side, levels: Levels = {}, palette: Palette = 'load'): Uint8Array {
  body.object.rotation.y = side === 'back' ? Math.PI : 0;
  body.setLevels(levels, palette, true); body.step(0.001, false);
  stage.draw();
  const gl = stage.renderer.getContext(), up = new Uint8Array(W * H * 4), out = new Uint8Array(W * H * 4);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, up);
  for (let y = 0; y < H; y++) out.set(up.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
  return out;
}

// ---------- 絵の計算 ----------
interface Rgb { w: number; h: number; at: Float32Array }
interface Layer { w: number; h: number; x: number; y: number; W: number; H: number; rgba: Uint8ClampedArray; sum: number }
type Paint = (i: number, alpha: number, c: number) => number;

/** 背景に重ねて、縮める */
function flatten(px: Uint8Array, scale: number): Rgb {
  const full = new OffscreenCanvas(W, H), g = full.getContext('2d')!, im = g.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    const k = 1 - px[i * 4 + 3]! / 255;
    for (let c = 0; c < 3; c++) im.data[i * 4 + c] = px[i * 4 + c]! + k * BACK[c]!;
    im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const w = Math.round(W * scale), h = Math.round(H * scale), small = new OffscreenCanvas(w, h), s = small.getContext('2d')!;
  s.imageSmoothingQuality = 'high'; s.drawImage(full, 0, 0, w, h);
  const d = s.getImageData(0, 0, w, h).data, at = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) at[i * 3 + c] = d[i * 4 + c]!;
  return { w, h, at };
}

function sweep(a: Float32Array, w: number, h: number, r: number, mean: boolean): Float32Array {
  for (const across of [true, false]) {
    const o = new Float32Array(w * h), step = across ? 1 : w, size = across ? w : h;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = across ? x : y, i = y * w + x;
      let v = 0;
      for (let d = Math.max(-r, -p); d <= Math.min(r, size - 1 - p); d++) v = mean ? v + a[i + d * step]! / (2 * r + 1) : Math.max(v, a[i + d * step]!);
      o[i] = v;
    }
    a = o;
  }
  return a;
}

const even = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);
/** 光の層の濃さの段。体の外へのにじみは薄いので、段の境目が見えないように、薄い所を細かくする */
const SOFT = [0, 0.03, 0.045, 0.07, 0.11, 0.17, 0.26, 0.4, 0.62, 1];

/** 濃さを段にそろえて（小さく圧縮できる）、空でない所だけを切り出す */
function cut(alpha: Float32Array, w: number, h: number, steps: readonly number[], paint: Paint): Layer {
  const all = new Uint8ClampedArray(w * h * 4);
  let x0 = w, x1 = -1, y0 = h, y1 = -1, sum = 0;
  for (let i = 0; i < w * h; i++) {
    const v = Math.min(1, alpha[i]!), k = steps.findIndex(s => s >= v), under = steps[k - 1] ?? 0, a = v - under < (steps[k]! - under) * 0.08 ? under : steps[k]!;
    if (a <= 0) continue;
    for (let c = 0; c < 3; c++) all[i * 4 + c] = paint(i, a, c);
    all[i * 4 + 3] = a * 255; sum += a;
    const x = i % w, y = Math.floor(i / w);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const L = { w: Math.max(0, x1 - x0 + 1), h: Math.max(0, y1 - y0 + 1), x: x0, y: y0, W: w, H: h, sum: sum / (w * h) };
  const rgba = new Uint8ClampedArray(L.w * L.h * 4);
  for (let y = 0; y < L.h; y++) rgba.set(all.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x0 + L.w) * 4), y * L.w * 4);
  return { ...L, rgba };
}

/**
 * from の上に濃さ1で重ねると to になる層。own（その部位の中 0〜1）では濃くして、段の境目が出ないようにする。
 * 外では、となりの部位の光を消さないように、なるべく薄くする
 */
function difference(from: Rgb, to: Rgb, own: Float32Array): Layer {
  const { w, h } = from, need = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    let a = 0;
    for (let c = 0; c < 3; c++) {
      const f = from.at[i * 3 + c]!, t = to.at[i * 3 + c]!;
      if (Math.abs(t - f) >= 2) a = Math.max(a, t > f ? (t - f) / Math.max(1, 255 - f) : (f - t) / Math.max(1, f));
    }
    need[i] = a < 0.03 ? 0 : a * (1 + own[i]! * Math.min(2, Math.max(0, (a - 0.05) * 15)));
  }
  return cut(sweep(sweep(need, w, h, 2, false), w, h, 2, true), w, h, SOFT, (i, a, c) => (to.at[i * 3 + c]! - (1 - a) * from.at[i * 3 + c]!) / a);
}

/** 1色で from を to に近づける層（回復の表示で、体を沈める） */
function wash(from: Rgb, to: Rgb, color: readonly number[]): Layer {
  const { w, h } = from, a = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    let up = 0, down = 0;
    for (let c = 0; c < 3; c++) { const k = color[c]! - from.at[i * 3 + c]!; up += (to.at[i * 3 + c]! - from.at[i * 3 + c]!) * k; down += k * k; }
    a[i] = Math.max(0, up / down);
  }
  return cut(sweep(sweep(a, w, h, 2, true), w, h, 2, true), w, h, even(40), (_i, _a, c) => color[c]!);
}

/** 土台。ガラスの縁の、足し算の光は、その分だけ濃くして収める */
function solid(px: Uint8Array): Layer {
  const a = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) a[i] = Math.max(px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!, px[i * 4 + 3]!) / 255;
  return cut(a, W, H, even(32), (i, k, c) => (px[i * 4 + c]! + (k - px[i * 4 + 3]! / 255) * BACK[c]!) / k);
}

async function encode(L: Layer, quality: number): Promise<string> {
  const c = new OffscreenCanvas(L.w, L.h);
  c.getContext('2d')!.putImageData(new ImageData(L.rgba as Uint8ClampedArray<ArrayBuffer>, L.w, L.h), 0, 0);
  const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality })).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(s);
}

/** 枠に対する位置と大きさ（%） */
const place = (L: Layer) => [L.x / L.W, L.y / L.H, L.w / L.W, L.h / L.H].map(v => Math.round(v * 1e5) / 1e3);

// ---------- 部位の輪郭（押したかの判定・絵が読めないときの代わり） ----------
const G = 2; // 輪郭を取る細かさ（枠の単位で 2 ごと）
/** 体のデータの番号（_reg）と重み（_wgt）で決まる部位 */
const NUMBERED = 'vW.x > 0.3 ? floor(vR + 0.5) + 1.0 : 0.0';
/** 脊柱起立筋は、番号がなく、場所で決まる（spine.ts）。広背筋・僧帽筋の上に重なるので、ほかの部位の輪郭は変えずに、別に取る */
const SPINE = `spine(vRest).x > 0.5 ? ${(REGIONS.indexOf('erector') + 1).toFixed(1)} : 0.0`;
function regionMap(side: Side, which: string): Int8Array {
  const look = new ShaderMaterial({
    side: FrontSide,
    vertexShader: 'attribute vec4 _reg; attribute vec4 _wgt; flat varying float vR; varying vec2 vW; varying vec3 vRest; void main() { vR = _reg.x; vW = _wgt.xy; vRest = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `flat varying float vR; varying vec2 vW; varying vec3 vRest; ${SPINE_GLSL} void main() { gl_FragColor = vec4((${which}) / 255.0, 1.0, 0.0, 1.0); }`,
  });
  const meshes = body.pickable, was = meshes.map(m => m.material);
  meshes.forEach(m => { m.material = look; });
  body.object.children.forEach(o => { o.visible = meshes.includes(o as never); });
  body.object.rotation.y = side === 'back' ? Math.PI : 0;
  const { renderer } = stage, gl = renderer.getContext(), px = new Uint8Array(W * H * 4);
  renderer.setRenderTarget(null); renderer.clear(); renderer.render(stage.scene, stage.camera);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
  meshes.forEach((m, i) => { m.material = was[i]!; });
  body.object.children.forEach(o => { o.visible = true; });
  look.dispose();
  // 縁の混ざった色を避けて、枠の 2×2 ごとに多いものを取る
  const w = W / G, h = H / G, out = new Int8Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const votes = new Map<number, number>();
    for (let k = 0; k < G * G; k++) {
      const j = ((H - 1 - (y * G + Math.floor(k / G))) * W + x * G + (k % G)) * 4, r = px[j]!;
      if (px[j + 3]! > 250 && r <= REGIONS.length) votes.set(r - 1, (votes.get(r - 1) ?? 0) + 1);
    }
    let best = 0; votes.forEach((n, r) => { if (r >= 0 && n > best) { best = n; out[y * w + x] = r; } });
  }
  return out;
}

/** その部位の中なら 1、縁でなめらかに 0 になる絵 */
function inside(map: Int8Array, r: number, w: number, h: number): Float32Array {
  const gw = W / G, gh = H / G, a = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = map[Math.floor((y + 0.5) / h * gh) * gw + Math.floor((x + 0.5) / w * gw)] === r ? 1 : 0;
  return sweep(sweep(a, w, h, 2, false), w, h, 4, true);
}

/** 塗ってある所の輪郭を、少ない点の多角形にする */
function trace(on: (x: number, y: number) => boolean, w: number, h: number, minArea: number, slack: number): string {
  const next = new Map<number, number[]>(), key = (x: number, y: number) => y * (w + 1) + x;
  const edge = (a: number, b: number) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!on(x, y)) continue;
    if (!on(x, y - 1)) edge(key(x, y), key(x + 1, y));
    if (!on(x + 1, y)) edge(key(x + 1, y), key(x + 1, y + 1));
    if (!on(x, y + 1)) edge(key(x + 1, y + 1), key(x, y + 1));
    if (!on(x - 1, y)) edge(key(x, y + 1), key(x, y));
  }
  const parts: string[] = [];
  for (const [start] of next) {
    while (next.get(start)?.length) {
      const loop: [number, number][] = [];
      for (let k = start; ;) { const to = next.get(k)?.pop(); if (to === undefined) break; loop.push([k % (w + 1), Math.floor(k / (w + 1))]); k = to; if (k === start) break; }
      let area = 0; loop.forEach(([x, y], i) => { const [u, v] = loop[(i + 1) % loop.length]!; area += x * v - u * y; });
      if (area / 2 < minArea) continue; // 小さなかけらと、中の穴は捨てる
      const half = Math.floor(loop.length / 2), ring = [...thin(loop.slice(0, half + 1), slack).slice(0, -1), ...thin([...loop.slice(half), loop[0]!], slack).slice(0, -1)];
      parts.push(`M${ring.map(([x, y]) => `${x * G} ${y * G}`).join('L')}Z`);
    }
  }
  return parts.join('');
}
function thin(line: [number, number][], slack: number): [number, number][] {
  const [ax, ay] = line[0]!, [bx, by] = line[line.length - 1]!, len = Math.hypot(bx - ax, by - ay);
  let far = 0, at = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const [x, y] = line[i]!, d = len < 1e-6 ? Math.hypot(x - ax, y - ay) : Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / len;
    if (d > far) { far = d; at = i; }
  }
  return far <= slack ? [line[0]!, line[line.length - 1]!] : [...thin(line.slice(0, at + 1), slack).slice(0, -1), ...thin(line.slice(at), slack)];
}

// ---------- 書き出し ----------
async function anchors(): Promise<Record<Side, Partial<Record<Muscle, Partial<Record<'left' | 'right', number[]>>>>>> {
  const place = document.createElement('div'); place.style.cssText = box.style.cssText; document.body.append(place);
  const avatar = await createAvatar(place, { reducedMotion: true, onPick() {}, onTurnStart() {}, onSettle() {}, onLost() { throw new Error('3Dが使えない'); } });
  const out = { front: {}, back: {} } as Awaited<ReturnType<typeof anchors>>;
  for (const side of ['front', 'back'] as const) {
    avatar.turnTo(side, true);
    for (const m of REGIONS) for (const hand of ['left', 'right'] as const) {
      const a = avatar.anchor(m, hand);
      if (a.visible) (out[side][m] ??= {})[hand] = [a.x, a.y].map(v => Math.round(v * devicePixelRatio * 10) / 10);
    }
  }
  avatar.dispose(); place.remove();
  return out;
}

/** 濃さ v のときの3Dに、いちばん近い opacity（体のデータに番号のある部位の平均。0.1 きざみ） */
type Fit = { up: number[]; down: number[] };
const newFit = (): Fit => ({ up: Array(11).fill(0), down: Array(11).fill(0) });
function fit(f: Fit, k: number, from: Rgb, to: Rgb, now: Rgb): void {
  for (let i = 0; i < from.at.length; i++) { const d = to.at[i]! - from.at[i]!; if (d) { f.up[k]! += d * (now.at[i]! - from.at[i]!); f.down[k]! += d * d; } }
}
const curve = (f: Fit) => f.up.map((u, i) => (f.down[i] ? Math.round(Math.min(1, Math.max(0, u / f.down[i]!)) * 1000) / 1000 : 0));

export async function makeStills() {
  const files: Record<string, string> = {}, anchor = await anchors(), sides: Record<string, unknown> = {};
  const fits = { warm: newFit(), hot: newFit(), cool: newFit() };
  for (const side of ['front', 'back'] as const) {
    const off = shoot(side), rested = shoot(side, {}, 'recovery'), small = flatten(off, LIGHT), dark = flatten(rested, LIGHT);
    const base = solid(off), dim = wash(flatten(off, 0.5), flatten(rested, 0.5), DARK);
    files[side] = await encode(base, 0.72); files[`${side}-dim`] = await encode(dim, 0.5);
    const numbered = regionMap(side, NUMBERED), spine = regionMap(side, SPINE), gw = W / G, gh = H / G;
    const skin = (x: number, y: number) => x >= 0 && y >= 0 && x < gw && y < gh && off[(y * G * W + x * G) * 4 + 3]! > 40;
    const muscles: Record<string, unknown> = {};
    for (const [r, m] of REGIONS.entries()) {
      const see = (v: number, p: Palette = 'load') => flatten(shoot(side, { [m]: v }, p), LIGHT), map = m === 'erector' ? spine : numbered;
      const some = see(WARM), full = see(1), rest = see(1, 'recovery'), own = inside(map, r, small.w, small.h), hot = difference(some, full, own);
      if (hot.sum < 0.0012) continue; // この向きからは、ほとんど見えない
      const warm = difference(small, some, own), cool = difference(dark, rest, own);
      files[`${side}-${m}-warm`] = await encode(warm, 0.6); files[`${side}-${m}-hot`] = await encode(hot, 0.6); files[`${side}-${m}-cool`] = await encode(cool, 0.6);
      muscles[m] = { area: Math.round(map.filter(v => v === r).length / map.length * 1000) / 10, path: trace((x, y) => x >= 0 && y >= 0 && x < gw && y < gh && map[y * gw + x] === r, gw, gh, 40, 1.6), ...anchor[side][m], warm: place(warm), hot: place(hot), cool: place(cool) };
      if (m === 'erector') continue; // あとから足した部位で、ほかの部位の濃さが変わらないように、平均に入れない
      for (let k = 1; k <= 10; k++) {
        const v = k / 10, now = see(v);
        if (v < WARM) fit(fits.warm, k, small, some, now); else fit(fits.hot, k, some, full, now);
        fit(fits.cool, k, dark, rest, see(v, 'recovery'));
      }
    }
    sides[side] = { base: place(base), dim: place(dim), outline: trace(skin, gw, gh, 200, 1.1), muscles };
  }
  return { files, sides, curves: { warm: curve(fits.warm).map((v, i) => (i / 10 >= WARM ? 1 : v)), hot: curve(fits.hot), cool: curve(fits.cool) } };
}
Object.assign(window, { makeStills });
document.body.dataset.ready = '1';
