// 描く仕組み。canvas・カメラ・光のにじみ・描く時機をまとめる。今日の画面とフォームの両方が使う。
// 描くのは、見えていて、動いているときだけ。
import {
  CustomBlending, LinearFilter, Mesh, NoBlending, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PerspectiveCamera, PlaneGeometry,
  RGBAFormat, Scene, ShaderMaterial, UnsignedByteType, Vector2, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import type { Body } from './body.ts';
import { QUALITY, createTuner } from './quality.ts';

export interface StageOptions {
  /** 時間を進める（秒）。描く必要があれば true を返す。false が続くと、次に invalidate() が呼ばれるまで止まる */
  frame(seconds: number, now: number): boolean;
  /** 1枚描く直前（床の影など、別の所に描いておくもの） */
  before?(): void;
  /** 1枚描いたあと */
  drawn?(): void;
  resized?(width: number, height: number): void;
  /** 動き続ける画面（フォーム）で true にすると、遅い端末では、画素の細かさとぼかしを自動で落とす */
  adapt?: boolean;
  /** WebGL が使えなくなった（途中で失われた・見た目のプログラムが動かない） */
  lost(): void;
}

export interface Stage {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly size: { width: number; height: number };
  /** これまでに描いた枚数（確かめ用） */
  readonly frames: number;
  setBody(body: Body): void;
  invalidate(): void;
  /** すぐに1枚描く */
  draw(): void;
  resize(): void;
  pause(): void;
  resume(): void;
  dispose(): void;
}

const QUAD_VERTEX = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const BLUR_FRAGMENT = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uDir;
void main() {
  vec4 c = texture2D(uTex, vUv) * 0.1964825501511404;
  c += (texture2D(uTex, vUv + uDir * 1.411764705882353) + texture2D(uTex, vUv - uDir * 1.411764705882353)) * 0.2969069646728344;
  c += (texture2D(uTex, vUv + uDir * 3.2941176470588234) + texture2D(uTex, vUv - uDir * 3.2941176470588234)) * 0.09447039785044732;
  c += (texture2D(uTex, vUv + uDir * 5.176470588235294) + texture2D(uTex, vUv - uDir * 5.176470588235294)) * 0.010381362401148057;
  gl_FragColor = c;
}`;
const GLOW_FRAGMENT = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D uTex; uniform sampler2D uTex2;
void main() {
  vec3 g = texture2D(uTex, vUv).rgb * 0.42 + texture2D(uTex2, vUv).rgb * 0.80;
  g = 1.0 - exp(-g);
  gl_FragColor = vec4(g, max(g.r, max(g.g, g.b)) * 0.35);
}`;

/** GPU がなく、CPU だけで描いている（仮想の機械など）。1コマに何百ミリ秒もかかり、ほかの操作まで止まるので、3D は使わない */
function isSoftware(gl: WebGL2RenderingContext): boolean {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
}

/** WebGL2 が使えないとき・遅すぎるときは例外を投げる（呼ぶ側で受けて、静止画の体にする） */
export function createStage(container: HTMLElement, options: StageOptions): Stage {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y;outline:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent';
  const look = { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' } as const;
  const context = canvas.getContext('webgl2', { ...look, depth: true, stencil: false });
  if (!context) throw new Error('WebGL2 が使えません');
  if (isSoftware(context)) { context.getExtension('WEBGL_lose_context')?.loseContext(); throw new Error('GPU がないので、3D は使いません'); }
  const renderer = new WebGLRenderer({ canvas, context, ...look });
  container.append(canvas);
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  const scene = new Scene(), camera = new PerspectiveCamera(20, 1, 0.5, 20);
  let body: Body | null = null;

  // ---- 光のにじみ: 熱だけを小さな画面に描いて、ぼかして重ねる ----
  const target = (depthBuffer: boolean) => new WebGLRenderTarget(4, 4, { format: RGBAFormat, type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer });
  const heat = target(true), a = target(false), b = target(false), c = target(false), d = target(false);
  const quadScene = new Scene(), quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const uTex: { value: WebGLRenderTarget['texture'] | null } = { value: null }, uDir = { value: new Vector2() };
  const blurLook = new ShaderMaterial({ uniforms: { uTex, uDir }, vertexShader: QUAD_VERTEX, fragmentShader: BLUR_FRAGMENT, depthTest: false, depthWrite: false, blending: NoBlending });
  const glowLook = new ShaderMaterial({
    uniforms: { uTex: { value: a.texture }, uTex2: { value: c.texture } }, vertexShader: QUAD_VERTEX, fragmentShader: GLOW_FRAGMENT, depthTest: false, depthWrite: false, transparent: true,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), blurLook);
  quad.frustumCulled = false; quadScene.add(quad);
  function blur(src: WebGLRenderTarget, dst: WebGLRenderTarget, x: number, y: number): void {
    quad.material = blurLook; uTex.value = src.texture; uDir.value.set(x / src.width, y / src.height);
    renderer.setRenderTarget(dst); renderer.render(quadScene, quadCamera);
  }

  // ---- 状態 ----
  let disposed = false, isLost = false, paused = false, onScreen = true, dirty = true;
  let raf = 0, last = 0, frames = 0;
  const tuner = options.adapt ? createTuner() : null;
  const size = { width: 1, height: 1 };
  const active = () => !disposed && !isLost && !paused && onScreen && document.visibilityState !== 'hidden';
  function invalidate(): void {
    dirty = true;
    if (!raf && active()) { last = performance.now(); raf = requestAnimationFrame(loop); }
  }
  function loop(now: number): void {
    if (!active()) { raf = 0; return; }
    if (tuner && now - last < 200 && tuner.add(now - last)) resize();
    const seconds = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    const forced = dirty; dirty = false;
    const busy = options.frame(seconds, now);
    raf = 0; // ここまで残しておくと、frame の中で invalidate() が呼ばれても時計（last）が進まず、次の1コマの時間が短く出ない
    if (busy || forced || dirty) { raf = requestAnimationFrame(loop); draw(); }
  }
  function draw(): void {
    if (!body || disposed || isLost) return;
    renderer.info.reset();
    options.before?.();
    const glow = body.hottest > 0.03, { uMask, uView } = body.uniforms;
    if (glow || uMask) {
      body.glowOnly(true);
      renderer.setRenderTarget(heat); renderer.clear(); renderer.render(scene, camera);
      body.glowOnly(false);
      blur(heat, b, 1, 0); blur(b, a, 0, 1);
      if (glow) { blur(a, d, 1.6, 0); blur(d, c, 0, 1.6); blur(c, d, 2.2, 0); blur(d, c, 0, 2.2); }
      if (uMask) { uMask.value = a.texture; renderer.getDrawingBufferSize(uView!.value); }
    }
    renderer.setRenderTarget(null); renderer.clear();
    renderer.render(scene, camera);
    if (glow) { quad.material = glowLook; renderer.render(quadScene, quadCamera); }
    frames++;
    options.drawn?.();
  }
  function resize(): void {
    const w = container.clientWidth, h = container.clientHeight;
    if (disposed || w < 1 || h < 1) return; // 隠れている間は、大きさを変えない
    size.width = w; size.height = h;
    const { pixels, glow } = QUALITY[tuner?.level ?? 0]!, ratio = Math.min(globalThis.devicePixelRatio || 1, pixels);
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const bw = Math.max(8, Math.round((w * ratio) / glow)), bh = Math.max(8, Math.round((h * ratio) / glow));
    for (const t of [heat, a, b]) t.setSize(bw, bh);
    for (const t of [c, d]) t.setSize(Math.max(4, bw >> 2), Math.max(4, bh >> 2));
    options.resized?.(w, h);
    camera.updateProjectionMatrix();
    invalidate();
  }

  const onVisibility = () => invalidate();
  const fail = () => { if (isLost || disposed) return; isLost = true; cancelAnimationFrame(raf); raf = 0; options.lost(); };
  const onContextLost = (e: Event) => { e.preventDefault(); fail(); };
  renderer.debug.onShaderError = () => queueMicrotask(fail); // 見た目のプログラムが動かない端末
  document.addEventListener('visibilitychange', onVisibility);
  canvas.addEventListener('webglcontextlost', onContextLost);
  const seen = new IntersectionObserver(list => { onScreen = list[list.length - 1]?.isIntersecting ?? true; invalidate(); });
  // 大きさを変えると、面の絵が消える。次のコマを待たずに描く（iPhone は、縦に持ちかえたあとなど、画面の高さが続けて変わることがある）
  const sized = new ResizeObserver(() => { resize(); draw(); });
  seen.observe(canvas); sized.observe(container);

  return {
    canvas, renderer, scene, camera, size,
    get frames() { return frames; },
    setBody(next) { body = next; scene.add(next.object); resize(); },
    invalidate, draw, resize,
    pause() { paused = true; cancelAnimationFrame(raf); raf = 0; },
    resume() { paused = false; invalidate(); },
    dispose() {
      if (disposed) return;
      disposed = true; cancelAnimationFrame(raf); raf = 0;
      seen.disconnect(); sized.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      body?.dispose();
      for (const t of [heat, a, b, c, d]) t.dispose();
      blurLook.dispose(); glowLook.dispose(); quad.geometry.dispose();
      renderer.dispose();
      canvas.width = canvas.height = 1; // iPhone は、文脈を手放しても、描いていた面（1枚 30MB ほど）をしばらく持ち続ける。小さくしてから手放す
      renderer.forceContextLoss(); // すぐに手放す（文脈の数には上限がある）
      canvas.remove();
    },
  };
}
