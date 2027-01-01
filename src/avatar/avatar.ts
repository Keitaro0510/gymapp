// 今日の画面の、3Dの体の入口。three.js を読むのはこのフォルダの中だけで、画面からは import('…/avatar.ts') で後から読む。
// 横になぞると指について回り、離した速さで前か後ろに止まる。縦のなぞりはページのスクロールに渡す。
import { Raycaster, Vector2, Vector3 } from 'three';
import type { BufferGeometry, Mesh, PerspectiveCamera } from 'three';
import type { Muscle } from '../muscles.ts';
import type { Levels } from '../coach/types.ts';
import { NO_WAVE, REGIONS, createBody, loadParts } from './body.ts';
import type { Body, Palette } from './body.ts';
import { FRAME } from './frame.ts';
import { opensSpine, spineAt } from './spine.ts';
import type { Shine } from './spine.ts';
import { createStage } from './stage.ts';
import type { Stage } from './stage.ts';

export type Side = 'front' | 'back';
export type { Palette } from './body.ts';

export interface AvatarOptions {
  reducedMotion: boolean;
  /** 部位を押した（体の、光る部位でない所は null。体の外は呼ばない） */
  onPick(muscle: Muscle | null): void;
  onTurnStart(): void;
  /** 止まる向きが決まった（指を離した・turnTo）。前／後の切り替えを、止まるのを待たずに変えるときに使う */
  onHead?(side: Side): void;
  onSettle(side: Side): void;
  /** 使えなくなった（WebGL2 がない・データが読めない・途中で失われた）。1回だけ呼ぶ。このあとは静止画の体に替える */
  onLost(): void;
  /** 体の向きが変わって1枚描くたび。引き出し線の先（anchor）を取り直すときに使う */
  onMove?(): void;
}

export interface Avatar {
  setLevels(levels: Levels, palette: Palette, immediate?: boolean): void;
  /** 向きを変える。immediate は、動きを見せずに一瞬で（最初の向き） */
  turnTo(side: Side, immediate?: boolean): void;
  select(muscle: Muscle | null): void;
  /** 自己ベストの光。部位の中を下から上へ光が走り抜けてから、強く灯って、元の濃さに戻る */
  flash(muscles: readonly Muscle[]): void;
  /** 引き出し線の先（canvas の左上からの px）。その部位が手前に見えていなければ visible=false。左右のある部位は、prefer の側（画面の左右）を選ぶ */
  anchor(muscle: Muscle, prefer?: 'left' | 'right'): { x: number; y: number; visible: boolean };
  resize(): void;
  pause(): void;
  resume(): void;
  dispose(): void;
}

/** 3D が使えないときに返す、何もしない体 */
const INERT: Avatar = {
  setLevels() {}, turnTo() {}, select() {}, flash() {}, anchor: () => ({ x: 0, y: 0, visible: false }), resize() {}, pause() {}, resume() {}, dispose() {},
};

const DRAG = 0.62 * Math.PI / 180;       // 1px なぞると 0.62度
const FLASH = { wave: 0.7, rise: 0.5, peak: 0.8, end: 2.3 }; // 自己ベストの光（秒）: 帯が抜けるまで・灯り始め・いちばん強い・戻る
const SWAY = { size: 0.16, speed: 0.55, fadeIn: 2, hold: 9, fadeOut: 4 }; // 触らないとき、しばらくゆっくり揺れて、止まる

export async function createAvatar(container: HTMLElement, options: AvatarOptions): Promise<Avatar> {
  let told = false;
  const lost = () => { if (!told) { told = true; options.onLost(); } };
  let stage: Stage | null = null;
  try {
    const parts = await loadParts();
    const body = createBody(parts);
    const turning = createTurning(container, options, body, lost);
    stage = turning.stage;
    return turning.avatar;
  } catch {
    stage?.dispose();
    lost();
    return INERT;
  }
}

/** 全身が入るカメラ。体の高さの約1.1倍を写し、横が狭いときは枠（FRAME）の幅に合わせる。静止画も、これで写す */
export function aim(camera: PerspectiveCamera, bounds: Body['bounds'], width: number, height: number): void {
  const tall = (bounds.top - bounds.bottom) * 1.095, middle = (bounds.top + bounds.bottom) / 2;
  const distance = tall * Math.max(1, (FRAME.width / FRAME.height) * (height / width)) / 2 / Math.tan((camera.fov * Math.PI) / 360);
  camera.position.set(0, middle + 0.02, distance); camera.lookAt(0, middle, 0);
  camera.near = distance - 1.2; camera.far = distance + 1.2;
}

function createTurning(container: HTMLElement, options: AvatarOptions, body: Body, lost: () => void): { stage: Stage; avatar: Avatar } {
  const HALF = Math.PI;
  let angle = 0, speed = 0, goal: number | null = null, turning = false;
  let swayTime = 0, swayBase = 0, moved = true;
  const flash = { time: FLASH.end, muscles: [] as number[] };
  const spots = anchorSpots(body);

  const stage = createStage(container, {
    lost,
    frame(seconds) {
      const before = angle;
      let busy = body.step(seconds, !options.reducedMotion && swayTime < SWAY.hold + SWAY.fadeOut);
      if (goal !== null) {
        // ばねで止まる。1回の刻みを細かくして、遅い端末でも飛ばないようにする
        for (let left = seconds; left > 0 && goal !== null; left -= 0.008) {
          const dt = Math.min(0.008, left);
          speed += ((goal - angle) * 130 - speed * 19) * dt; angle += speed * dt;
          if (Math.abs(goal - angle) < 0.0035 && Math.abs(speed) < 0.035) settle(goal);
        }
        busy = true;
      } else if (!drag && !options.reducedMotion && swayTime < SWAY.fadeIn + SWAY.hold + SWAY.fadeOut) {
        swayTime += seconds;
        const size = Math.min(1, swayTime / SWAY.fadeIn) * Math.min(1, Math.max(0, (SWAY.fadeIn + SWAY.hold + SWAY.fadeOut - swayTime) / SWAY.fadeOut));
        angle = swayBase + Math.sin(swayTime * SWAY.speed) * SWAY.size * size;
        busy = true;
      }
      if (flash.time < FLASH.end) {
        flash.time = Math.min(FLASH.end, flash.time + seconds);
        const t = flash.time, run = Math.min(1, t / FLASH.wave), up = Math.min(1, Math.max(0, (t - FLASH.rise) / (FLASH.peak - FLASH.rise))), down = Math.min(1, (FLASH.end - t) / (FLASH.end - FLASH.peak));
        const { uFlash, uWave } = body.uniforms, still = options.reducedMotion;
        for (const i of flash.muscles) {
          uWave.value[i] = run < 1 && !still ? -3 + 6.4 * run * run * (3 - 2 * run) : NO_WAVE;
          uFlash.value[i] = t < FLASH.end ? 0.06 + 1.1 * up * up * (3 - 2 * up) * down * down : 0;
        }
        busy = true;
      }
      if (angle !== before) moved = true;
      body.object.rotation.y = angle;
      return busy;
    },
    drawn() { if (moved) { moved = false; options.onMove?.(); } },
    resized(width, height) { aim(stage.camera, body.bounds, width, height); moved = true; },
  });
  stage.setBody(body);

  const sideOf = (a: number): Side => (Math.round(a / HALF) % 2 === 0 ? 'front' : 'back');
  function settle(at: number): void {
    if (angle !== at) moved = true;
    angle = at; speed = 0; goal = null; swayBase = at; swayTime = 0;
    if (turning) { turning = false; options.onSettle(sideOf(at)); }
  }
  function begin(): void { if (!turning) { turning = true; options.onTurnStart(); } }
  function goTo(to: number, immediate = false): void {
    options.onHead?.(sideOf(to));
    if (options.reducedMotion || immediate) { begin(); settle(to); } else { begin(); goal = to; }
    stage.invalidate();
  }

  // ---- 指の操作 ----
  let drag: { id: number; x: number; y: number; from: number; lastX: number; time: number; turned: boolean } | null = null;
  const { canvas } = stage;
  const down = (e: PointerEvent) => {
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: angle, lastX: e.clientX, time: e.timeStamp, turned: false };
    if (goal !== null) { goal = null; speed = 0; } // 回っている途中で触ったら、そこで止まって指につく
    try { canvas.setPointerCapture(e.pointerId); } catch { /* 指がもう離れている */ }
  };
  const move = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.turned) {
      if (Math.abs(e.clientX - drag.x) < 5) return;
      drag.turned = true; drag.x = e.clientX; drag.lastX = e.clientX; drag.time = e.timeStamp; speed = 0; begin();
    }
    const ms = Math.max(1, e.timeStamp - drag.time);
    speed = speed * 0.6 + (((e.clientX - drag.lastX) * DRAG) / ms) * 1000 * 0.4;
    drag.time = e.timeStamp; drag.lastX = e.clientX;
    angle = drag.from + (e.clientX - drag.x) * DRAG; moved = true;
    stage.invalidate();
  };
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (!d.turned && !turning) {
      if (e.type === 'pointerup' && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10) pick(e.clientX, e.clientY);
      return;
    }
    if (e.timeStamp - d.time > 90) speed = 0; // 止めてから離した
    const fling = options.reducedMotion ? 0 : Math.max(-2.1, Math.min(2.1, speed * 0.22));
    goTo(Math.round((angle + fling) / HALF) * HALF);
  };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  const ray = new Raycaster(), point = new Vector2(), away = new Vector3(), SPINE = REGIONS.indexOf('erector');
  function pick(clientX: number, clientY: number): void {
    const r = canvas.getBoundingClientRect();
    point.set(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2);
    body.object.updateMatrixWorld(true);
    ray.setFromCamera(point, stage.camera);
    const hit = ray.intersectObjects([...body.pickable], false)[0];
    if (!hit?.face) return;
    const g = (hit.object as Mesh).geometry as BufferGeometry, reg = g.getAttribute('_reg'), wgt = g.getAttribute('_wgt'), i = hit.face.a;
    // すぐ隣が光る部位なら、そこに寄せる（指先は太い）
    const second = wgt.getX(i) <= 0.12, weight = second ? wgt.getY(i) : wgt.getX(i), own = weight > 0.12 ? Math.round(second ? reg.getY(i) : reg.getX(i)) : -1;
    // 脊柱起立筋は、体のデータに番号がないので、場所と、いまの見え方で決める（spine.ts）。明るさは body.ts の光と同じ式で、部位の真ん中ほど明るい
    const at = body.object.worldToLocal(hit.point), { uLevel, uRecovery, uCenter, uSigma, uAim } = body.uniforms;
    const shine = (region: number, part: number): Shine => {
      const center = uCenter.value[region], size = uSigma.value[region], aim = uAim.value[region];
      if (!center || !size || !aim) return { bright: 0, level: 0 };
      away.set(-Math.abs(at.x), at.y, at.z).sub(center).divide(size);
      return { bright: part * (aim.z + aim.w * Math.exp(-0.62 * away.lengthSq())), level: uLevel.value[region] ?? 0 };
    };
    options.onPick(opensSpine(at, shine(own, weight), shine(SPINE, 1), uRecovery.value > 0.5) ? 'erector' : REGIONS[own] ?? null);
  }

  const p = new Vector3(), n = new Vector3(), up3 = new Vector3(0, 1, 0);
  const avatar: Avatar = {
    setLevels(levels, palette, immediate = false) { body.setLevels(levels, palette, immediate || options.reducedMotion); stage.invalidate(); },
    turnTo(side, immediate = false) {
      const now = Math.round((goal ?? angle) / HALF);
      if (sideOf(now * HALF) !== side) goTo((now + (side === 'back' ? 1 : -1)) * HALF, immediate);
    },
    select(muscle) { body.select(muscle); stage.invalidate(); },
    flash(muscles) {
      body.uniforms.uFlash.value.fill(0); body.uniforms.uWave.value.fill(NO_WAVE);
      flash.muscles = muscles.map(m => REGIONS.indexOf(m)).filter(i => i >= 0); flash.time = 0;
      stage.invalidate();
    },
    anchor(muscle, prefer) {
      let best = { x: 0, y: 0, visible: false }, score = -Infinity;
      for (const s of spots.get(muscle) ?? []) {
        n.copy(s.normal).applyAxisAngle(up3, angle);
        if (n.z < 0.3) continue;
        p.copy(s.at).applyAxisAngle(up3, angle).project(stage.camera);
        const x = (p.x + 1) / 2 * stage.size.width, y = (1 - p.y) / 2 * stage.size.height;
        const v = n.z + (prefer ? (prefer === 'left' ? -p.x : p.x) * 4 : 0);
        if (v > score) { score = v; best = { x, y, visible: true }; }
      }
      return best;
    },
    resize: () => stage.resize(), pause: () => stage.pause(), resume: () => stage.resume(),
    dispose() {
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
      stage.dispose();
    },
  };
  return { stage, avatar };
}

interface Spot { at: Vector3; normal: Vector3 }

/** 引き出し線の先にする点。部位ごとに、前向き・後ろ向きの面の真ん中あたりを、左右1つずつ */
function anchorSpots(body: Body): Map<Muscle, Spot[]> {
  const g = body.pickable[0]?.geometry as BufferGeometry;
  const p = g.getAttribute('position'), nor = g.getAttribute('normal'), reg = g.getAttribute('_reg'), wgt = g.getAttribute('_wgt');
  const half = p.count / 2, spots = new Map<Muscle, Spot[]>();
  REGIONS.forEach((muscle, r) => {
    const list: Spot[] = [], inside = (i: number): boolean => (muscle === 'erector' ? spineAt(p.getX(i), p.getY(i), p.getZ(i)) > 0.6 : Math.round(reg.getX(i)) === r && wgt.getX(i) > 0.6);
    for (const facing of [1, -1]) {
      const own: number[] = [], mean = new Vector3(), v = new Vector3();
      for (let i = 0; i < half; i++) if (inside(i) && nor.getZ(i) * facing > 0.5) { own.push(i); mean.add(v.fromBufferAttribute(p, i)); }
      if (own.length < 12) continue;
      mean.divideScalar(own.length);
      let best = own[0] ?? 0, near = Infinity;
      for (const i of own) { const d = v.fromBufferAttribute(p, i).distanceToSquared(mean); if (d < near) { near = d; best = i; } }
      for (const side of [1, -1]) {
        list.push({ at: new Vector3(p.getX(best) * side, p.getY(best), p.getZ(best)), normal: new Vector3(nor.getX(best) * side, nor.getY(best), nor.getZ(best)) });
      }
    }
    spots.set(muscle, list);
  });
  return spots;
}
