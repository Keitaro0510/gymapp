// 種目のフォームを見せる、3Dの体の入口。RigFrame（src/forms/rig.ts の solve が作る）を受け取って、その形に体を曲げて描く。
// three.js を読むので、画面からは import('…/avatar/form-stage.ts') で後から読む。
// 座標はすべて W（床が y=0、x は本人の左が＋、z は前が＋、単位は m）
import {
  BackSide, CustomBlending, DataTexture, DirectionalLight, FloatType, Group, HemisphereLight, LinearFilter, Mesh, MeshBasicMaterial, NoBlending, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera,
  PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, UnsignedByteType, Vector2, Vector3, WebGLRenderTarget,
} from 'three';
import type { Material, PerspectiveCamera } from 'three';
import type { Muscle } from '../muscles.ts';
import type { Aims } from '../forms/light.ts';
import type { RigFrame, Vec3 } from '../forms/skeleton.ts';
import { createBody, readParts } from './body.ts';
import type { Body, BodyParts } from './body.ts';
import { SKIN_GLSL, boneTable, fillBones } from './skin.ts';
import { createStage } from './stage.ts';
import type { Stage } from './stage.ts';

export interface FormCamera {
  /** 見る向き（度）。0 は体の正面、＋で本人の左側へ回り込む */
  yaw: number;
  /** 見下ろす角度（度） */
  pitch: number;
  /** target からカメラまでの距離（m）。縦に、およそ 0.35 × distance の長さが写る（画角は縦に20度）。画面の縦横に合わせた距離は、呼ぶ側が決める（src/forms/camera.ts の frameMove） */
  distance: number;
  /** 画面の真ん中に写す点 */
  target: Vec3;
  /** 横に回したときに、見下ろす角度に足す分（度）と、離れる倍率。横の向きだけで決まり、yaw では 0 と 1（src/forms/camera.ts の liftFor） */
  lift?: (yaw: number) => { up: number; back: number };
}

export interface FormStage {
  /** 器具を入れる入れ物。座標は W。影を落とさないもの（床に敷くマット）は、three の layers の 1 に入れる */
  readonly props: Group;
  /** 体を、この形に曲げる */
  setFrame(frame: RigFrame): void;
  /** 部位の光（0〜1）。毎フレーム呼んでもよい */
  setLevels(levels: Partial<Record<Muscle, number>>): void;
  /** 部位の光を、部位のどこに・左右どちらに当てるか（src/forms/light.ts）。種目を替えたときに呼ぶ */
  aim(aims: Aims): void;
  /** immediate でなければ、なめらかに動く。指で回した・寄せた・ずらした分は、ここで元に戻る。体を2回続けて押すと、ここへもどる */
  setCamera(v: FormCamera, immediate?: boolean): void;
  /** 毎フレームの前に呼ぶ関数を1つ登録する（秒を渡す）。登録している間は描き続け、null で止まる */
  onFrame(fn: ((seconds: number) => void) | null): void;
  resize(): void;
  pause(): void;
  resume(): void;
  dispose(): void;
}

export interface FormStageOptions {
  reducedMotion: boolean;
  /** 体を見せる所（題と操作にかからない所）。2本の指でずらしても、体がここから消えないようにする。なければ、絵の全体 */
  room?: HTMLElement;
  /** 使えなくなった（GPU や WebGL2 がない・データが読めない・途中で失われた）。1回だけ呼ぶ */
  onLost(): void;
}

let loading: Promise<BodyParts> | null = null;
function loadFormParts(): Promise<BodyParts> {
  loading ??= readParts(new URL('./form-body.glb', import.meta.url).href).catch((e: unknown) => { loading = null; throw e; });
  return loading;
}

/** 使えないときも例外は投げず、onLost を呼んで、何もしない入口を返す */
export async function createFormStage(container: HTMLElement, options: FormStageOptions): Promise<FormStage> {
  let told = false;
  const lost = () => { if (!told) { told = true; options.onLost(); } };
  try {
    const parts = await loadFormParts();
    if (!container.isConnected) throw new Error('読んでいる間に閉じた'); // 見えない体を作らない
    return build(container, options, parts, lost);
  } catch {
    lost();
    return { props: new Group(), setFrame() {}, setLevels() {}, aim() {}, setCamera() {}, onFrame() {}, resize() {}, pause() {}, resume() {}, dispose() {} };
  }
}

interface Point { x: number; y: number }
const RAD = Math.PI / 180;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const TURN = 0.45, TILT = 0.28;             // 1px なぞったときの角度（度）
const PITCH = [1, 62] as const, ZOOM = [0.45, 1.3] as const;
const TAP = { still: 10, long: 250, again: 320, near: 40 }; // 「押した」とみなす、指のずれ（px）と長さ（ms）。2回めまでの間（ms）と離れぐあい（px）

/** 体を見せる所の、真ん中の高さ（絵の真ん中から下へ）と、縦の長さ。絵の縦の長さを 1 とする */
export interface Room { mid: number; tall: number }
const NEAR = 0.3, spot = new Vector3(); // NEAR が 0.4 だと、題や操作のきわに、手や足の先しか残らない。0.25 だと、足先などに寄せたときに、指の下からずれる
/**
 * 指でずらした分 pan を、体が消えない所までにする。いまの姿勢の関節のうち、見せる所の真ん中にいちばん近いものが、見せる所の縦の NEAR 倍より離れたら、その分だけ引きもどす。
 * 体を箱で囲んで、その端までにすると、体のない角まで行けて、体が消える
 */
export function keepBody(pan: Vector2, joints: Float32Array, { fov, matrixWorldInverse }: PerspectiveCamera, zoom: number, room: Room): Vector2 {
  const size = 1 / (2 * zoom * Math.tan((fov / 2) * RAD)), far = NEAR * room.tall;
  let x = 0, y = 0, near = Infinity;
  for (let i = 0; i < joints.length; i += 3) {
    spot.fromArray(joints, i).applyMatrix4(matrixWorldInverse); // カメラから見た場所。z は、前が−
    const right = (-spot.x / spot.z) * size + pan.x, down = (spot.y / spot.z) * size + pan.y - room.mid, away = Math.hypot(right, down);
    if (away < near) { near = away; x = right; y = down; }
  }
  if (near > far) { pan.x -= x * (1 - far / near); pan.y -= y * (1 - far / near); }
  return pan;
}

function build(container: HTMLElement, options: FormStageOptions, parts: BodyParts, lost: () => void): FormStage {
  const table = boneTable(), bones = new DataTexture(table, table.length / 4, 1, RGBAFormat, FloatType), body = createBody(parts, bones), props = new Group();
  const floor = createFloor(bones, parts);
  let tick: ((seconds: number) => void) | null = null;

  // ---- カメラ ----
  const goal: { -readonly [k in Exclude<keyof FormCamera, 'lift'>]: k extends 'target' ? Vector3 : number } = { yaw: 25, pitch: 10, distance: 5.6, target: new Vector3(0, 0.88, 0) };
  const now = { ...goal, target: goal.target.clone() };
  let zoom = 1, zoomNow = 1, spin = 0; // 指で寄せた分と、離したあとの勢い（度／秒）
  const level = () => ({ up: 0, back: 1 });
  let lift: NonNullable<FormCamera['lift']> = level;
  function place(camera: PerspectiveCamera): void {
    const { up, back } = lift(now.yaw), d = now.distance * back, y = now.yaw * RAD, p = clamp(now.pitch + up, ...PITCH) * RAD;
    camera.position.set(now.target.x + Math.sin(y) * Math.cos(p) * d, now.target.y + Math.sin(p) * d, now.target.z + Math.cos(y) * Math.cos(p) * d);
    camera.lookAt(now.target);
    camera.near = Math.max(0.1, d - 2.6); camera.far = d + 4;
    // 指で寄せる・ずらすのは、カメラを動かさず、写った絵を広げてずらす（奥行きに関係なく、指の下の所が指の下に残る。器具の透け方も変わらない）
    camera.zoom = 1 / zoomNow; camera.setViewOffset(camera.aspect, 1, -panNow.x, -panNow.y, camera.aspect, 1);
  }
  // 指でずらした分。画面の縦の長さを 1 として、絵を右と下へ動かす
  const pan = new Vector2(), panNow = new Vector2();
  let joints: Float32Array = new Float32Array(3), room: Room = { mid: 0, tall: 1 }; // いまの姿勢の関節（W）と、体を見せる所
  /** ずらしを、体が消えない所までにする。指を離したら、元の大きさに近いほど、真ん中へもどす。元の大きさなら、ずれは 0 */
  function keepIn(): void {
    const most = fingers.size > 1 ? Infinity : Math.max(0, 1 / zoom - 1);
    if (most) keepBody(pan.clampLength(0, most), joints, stage.camera, zoom, room); else pan.set(0, 0);
  }
  /** カメラを進める。まだ動いていれば true */
  function follow(seconds: number): boolean {
    if (spin && fingers.size === 0) { goal.yaw += spin * seconds; now.yaw += spin * seconds; spin *= Math.exp(-seconds * 4.5); if (Math.abs(spin) < 2) spin = 0; }
    const k = options.reducedMotion ? 1 : 1 - Math.exp(-seconds * 7);
    keepIn();
    const left = Math.abs(goal.yaw - now.yaw) * 0.02 + Math.abs(goal.pitch - now.pitch) * 0.02 + Math.abs(goal.distance - now.distance) + Math.abs(zoom - zoomNow) + pan.distanceTo(panNow) + goal.target.distanceTo(now.target);
    if (left < 0.0004) { copyView(); return spin !== 0; }
    now.yaw += (goal.yaw - now.yaw) * k; now.pitch += (goal.pitch - now.pitch) * k; now.distance += (goal.distance - now.distance) * k; zoomNow += (zoom - zoomNow) * k; panNow.lerp(pan, k); now.target.lerp(goal.target, k);
    return true;
  }
  function copyView(): void { now.yaw = goal.yaw; now.pitch = goal.pitch; now.distance = goal.distance; zoomNow = zoom; panNow.copy(pan); now.target.copy(goal.target); }

  // ---- 描く ----
  const black = new MeshBasicMaterial({ color: 0x000000, opacity: 0, blending: NoBlending }), hidden = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const stage: Stage = createStage(container, {
    lost, adapt: true,
    frame(seconds) {
      tick?.(seconds);
      body.step(seconds, false);
      const moving = follow(seconds);
      place(stage.camera);
      return tick !== null || moving;
    },
    before() { floor.shade(stage, props); },
    resized() { place(stage.camera); },
  });
  const swapped: [Mesh, Material | Material[]][] = [];
  const shown: Body = {
    ...body,
    get hottest() { return body.hottest; },
    glowOnly(on) {
      body.glowOnly(on); floor.sheets.visible = !on;
      // 光のにじみのもとには、器具を黒で描く（体の前にある器具の所は、光らせない）。透ける器具は、うしろの光を消さない
      if (on) props.traverseVisible(o => { if (o instanceof Mesh) { const m = o.material as Material | Material[]; swapped.push([o, m]); o.material = (Array.isArray(m) ? m[0]! : m).transparent ? hidden : black; } });
      else for (const [o, m] of swapped.splice(0)) o.material = m;
    },
    dispose() { body.dispose(); floor.dispose(); bones.dispose(); black.dispose(); hidden.dispose(); },
  };
  stage.canvas.style.touchAction = 'none'; stage.camera.layers.enable(1); // 影の絵を作るカメラは、0 だけを見る
  const sky = new HemisphereLight(0xbfdcff, 0x0b1f4d, 1.6), sun = new DirectionalLight(0xe6f1ff, 2.2);
  sun.position.set(-1.6, 2.8, 2.4);
  stage.scene.add(props, floor.sheets, sky, sun);
  stage.setBody(shown);

  // ---- 指の操作: 横になぞると回り、縦で見下ろす角度、2本の指で寄る・ずらす。2回続けて押すと、初めの見え方にもどる ----
  const fingers = new Map<number, Point>();
  let last = 0;
  let parted = -Infinity;                   // 2本の指の、片方を離した時刻
  let wish = 1;                             // 2本の指の間から決まる大きさ。上限を超えた分も覚えておく（いちばん広げてずらす間に、指の間のわずかな伸び縮みで、少しずつ小さくならないように）
  let home: FormCamera | null = null;       // 初めの見え方（最後に setCamera で決めた所）
  let press = { x: 0, y: 0, at: 0, still: false }, tapped = { x: 0, y: 0, at: -Infinity }; // いま押している指と、前に押して離した所
  /** 2本の指の間と、その真ん中（画面の真ん中から。縦の長さを 1 とする） */
  const pair = () => {
    const [a, b] = [...fingers.values()] as [Point, Point], r = stage.canvas.getBoundingClientRect();
    return { gap: Math.hypot(a.x - b.x, a.y - b.y), x: ((a.x + b.x) / 2 - r.left - r.width / 2) / r.height, y: ((a.y + b.y) / 2 - r.top - r.height / 2) / r.height };
  };
  /** 体に触れている間は、操作の帯に指を渡さない（form-page.css）。下の指が帯に乗っても、2本の指で広げられる */
  const hold = () => { container.toggleAttribute('data-held', fingers.size > 0); };
  const down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.isPrimary) fingers.clear(); // 1本めの指。離れたことが届かなかった、前の指が残っていれば忘れる
    if (fingers.size > 1) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); spin = 0; last = e.timeStamp;
    press = { x: e.clientX, y: e.clientY, at: e.timeStamp, still: fingers.size === 1 };
    if (fingers.size === 2) { wish = zoom = zoomNow; pan.copy(panNow); }
    hold();
    try { stage.canvas.setPointerCapture(e.pointerId); } catch { /* 指がもう離れている */ }
  };
  const move = (e: PointerEvent) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y, before = fingers.size === 2 ? pair() : null;
    f.x = e.clientX; f.y = e.clientY;
    if (Math.hypot(f.x - press.x, f.y - press.y) > TAP.still) press.still = false;
    if (before) {
      const after = pair(), was = zoom;
      if (before.gap > 0 && after.gap > 0) { wish *= before.gap / after.gap; zoom = zoomNow = clamp(wish, ...ZOOM); }
      pan.set(after.x - ((before.x - pan.x) * was) / zoom, after.y - ((before.y - pan.y) * was) / zoom); // 指の真ん中にあった所が、いまの指の真ん中に来る
      keepIn(); panNow.copy(pan);
    } else if (e.timeStamp - parted > 120) { // 2本の指を離すときの、残った指のずれでは回さない
      goal.yaw -= dx * TURN; now.yaw -= dx * TURN; // 指についてくる
      const { up } = lift(goal.yaw), p = clamp(goal.pitch + dy * TILT, PITCH[0] - up, PITCH[1] - up); now.pitch += p - goal.pitch; goal.pitch = p;
      const s = Math.max(0.001, (e.timeStamp - last) / 1000); spin = spin * 0.6 + ((-dx * TURN) / s) * 0.4; last = e.timeStamp;
    }
    stage.invalidate();
  };
  const up = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    hold();
    if (fingers.size) { parted = e.timeStamp; if (Math.abs(1 / zoom - 1) < 0.08) zoom = 1; } // だいたい元の大きさなら、ぴったり元へ
    // 2回続けて押したら、初めの見え方へ。なぞった・長く押した・2本の指で触ったものは、数えない
    const tap = e.type === 'pointerup' && press.still && e.timeStamp - press.at < TAP.long;
    if (tap && home && press.at - tapped.at < TAP.again && Math.hypot(press.x - tapped.x, press.y - tapped.y) < TAP.near) { tapped.at = -Infinity; me.setCamera(home); return; }
    tapped = { x: press.x, y: press.y, at: tap ? e.timeStamp : -Infinity };
    if (options.reducedMotion || fingers.size || e.timeStamp - last > 90) spin = 0; else spin = clamp(spin, -420, 420);
    stage.invalidate();
  };
  const { canvas } = stage;
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  const me: FormStage = {
    props,
    setFrame(frame) { fillBones(frame, table); bones.needsUpdate = true; joints = frame.p; floor.follow(frame); stage.invalidate(); },
    setLevels(levels) { body.setLevels(levels, 'load', true); stage.invalidate(); },
    aim(aims) { body.aim(aims); stage.invalidate(); },
    setCamera(v, immediate = false) {
      goal.pitch = clamp(v.pitch, ...PITCH); goal.distance = v.distance; goal.target.set(...v.target); lift = v.lift ?? level; zoom = 1; spin = 0;
      goal.yaw = v.yaw + 360 * Math.round((now.yaw - v.yaw) / 360); // 近い方へ回る
      const all = container.getBoundingClientRect(), show = (options.room ?? container).getBoundingClientRect();
      if (all.height) room = { mid: (show.top + show.bottom - all.top - all.bottom) / 2 / all.height, tall: show.height / all.height };
      home = v; pan.set(0, 0);
      if (immediate || options.reducedMotion) copyView();
      stage.invalidate();
    },
    onFrame(fn) { tick = fn; stage.invalidate(); },
    resize: () => stage.resize(), pause: () => stage.pause(), resume: () => stage.resume(),
    dispose() {
      tick = null; fingers.clear(); hold();
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
      stage.dispose();
    },
  };
  return me;
}

// ---------- 床（体と器具のやわらかい影と、ごく薄い光の輪） ----------
interface Floor { readonly sheets: Group; follow(frame: RigFrame): void; shade(stage: Stage, props: Group): void; dispose(): void }

const FLOOR = 3.2;        // 影を作る範囲の幅（m）
const TEXELS = 128;

function createFloor(bones: DataTexture, parts: BodyParts): Floor {
  // 床の下から見上げて、床に近い所ほど濃く描く。それをぼかすと、足もとほど濃い影になる
  const view = new OrthographicCamera(-FLOOR / 2, FLOOR / 2, FLOOR / 2, -FLOOR / 2, 0, 2.6), scene = new Scene(), center = new Vector2();
  view.up.set(0, 0, 1);
  const shadeOf = (skinned: boolean) => new ShaderMaterial({
    uniforms: { uBone: { value: bones } }, defines: skinned ? { SKINNED: 1 } : {}, blending: NoBlending, side: BackSide,
    vertexShader: `
#ifdef SKINNED
${SKIN_GLSL}
#endif
varying float vH;
void main() {
  vec3 p = position, n = normal;
#ifdef SKINNED
  bend(p, n);
#endif
  vec4 w = modelMatrix * vec4(p, 1.0); vH = max(w.y, 0.0);
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: 'varying float vH; void main() { gl_FragColor = vec4(0.62 * exp(-vH * 7.0) + 0.30 * exp(-vH * 1.5)); }',
  });
  const bodyShade = shadeOf(true), propShade = shadeOf(false);
  bodyShade.side = propShade.side = 2; // 両面
  const body = new Mesh(parts.skin, bodyShade);
  body.frustumCulled = false; scene.add(body);
  const target = () => new WebGLRenderTarget(TEXELS, TEXELS, { format: RGBAFormat, type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter });
  const a = target(), b = target();
  const uTex = { value: a.texture }, uDir = { value: new Vector2() };
  const blur = new ShaderMaterial({
    uniforms: { uTex, uDir }, depthTest: false, depthWrite: false, blending: NoBlending,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uDir;
void main() { float s = 0.0, w = 0.0; for (int i = -5; i <= 5; i++) { float k = exp(-float(i * i) / 11.0); s += k * texture2D(uTex, vUv + uDir * float(i)).a; w += k; } gl_FragColor = vec4(s / w); }`,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), blur), quadScene = new Scene(), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false; quadScene.add(quad);

  // 2枚に分けて塗る。光の輪は、不透明なもののうちでいちばん先に（床に敷いたマットの下になる）、影は、そのあとで（マットの上に落ちる）
  const plane = new PlaneGeometry(FLOOR, FLOOR), sheets = new Group();
  for (const [transparent, paint] of [[false, `
  float ring = line(r, 0.62) * 0.34 + line(r, 0.98) * 0.20 + line(r, 1.36) * 0.10, pool = 0.16 * exp(-r * r * 1.5);
  gl_FragColor = vec4(vec3(0.42, 0.68, 1.0) * ring + vec3(0.16, 0.42, 0.95) * pool, ring * 0.5 + pool * 0.4);`], [true, `
  float dark = 0.78 * texture2D(uShade, p / ${FLOOR.toFixed(1)} + 0.5).a * (1.0 - smoothstep(1.2, 1.55, r)); // 影の絵は、横が x、縦が z
  gl_FragColor = vec4(vec3(0.006, 0.020, 0.075) * dark, dark);`]] as const) {
    const sheet = new Mesh(plane, new ShaderMaterial({
      uniforms: { uShade: { value: a.texture }, uCenter: { value: center } }, transparent, depthWrite: false,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
      vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vW; uniform sampler2D uShade; uniform vec2 uCenter;
float line(float r, float at) { float w = max(fwidth(r), 0.0012); return 1.0 - smoothstep(0.0, w * 1.5, abs(r - at)); }
void main() {
  vec2 p = vW.xz - uCenter; float r = length(p);${paint}
}`,
    }));
    sheet.rotation.x = -Math.PI / 2; sheet.renderOrder = -1; sheets.add(sheet);
  }

  const targetXZ = new Vector2(); let placed = false;
  return {
    sheets,
    follow({ p }) {
      // 骨盤と頭と足首の真ん中（寝る種目では、体の真ん中が骨盤からずれる）
      targetXZ.set((p[0]! + p[15]!) / 2, (p[2]! + p[17]!) / 2);
      if (!placed) { center.copy(targetXZ); placed = true; } else if (center.distanceTo(targetXZ) > 0.28) center.lerp(targetXZ, 0.12);
    },
    shade({ renderer }, props) {
      sheets.position.set(center.x, 0, center.y);
      view.position.set(center.x, -0.02, center.y); view.lookAt(center.x, 1, center.y);
      renderer.setRenderTarget(a); renderer.clear(); renderer.render(scene, view);
      const home = props.parent;
      if (home && props.children.length) { propScene.overrideMaterial = propShade; propScene.add(props); renderer.render(propScene, view); home.add(props); }
      const step = 1.5 / TEXELS;
      uTex.value = a.texture; uDir.value.set(step, 0); renderer.setRenderTarget(b); renderer.render(quadScene, flat);
      uTex.value = b.texture; uDir.value.set(0, step); renderer.setRenderTarget(a); renderer.render(quadScene, flat);
    },
    dispose() { a.dispose(); b.dispose(); bodyShade.dispose(); propShade.dispose(); blur.dispose(); quad.geometry.dispose(); plane.dispose(); for (const m of sheets.children) ((m as Mesh).material as Material).dispose(); },
  };
}
const propScene = new Scene();
