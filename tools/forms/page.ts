// 種目の姿勢を、縦（見る向き）× 横（進み具合）に並べて描く。sheet.mjs が、画面なしのブラウザで開いて撮る
import { AmbientLight, Color, DirectionalLight, GridHelper, HemisphereLight, PerspectiveCamera, Scene as Stage, WebGLRenderer } from 'three';
import type { Motion } from '../../src/forms/motion.ts';
import { glow, poseAt } from '../../src/forms/motion.ts';
import { cameraAt, frameMove } from '../../src/forms/camera.ts';
import { createProps } from '../../src/forms/props.ts';
import { loadMove } from '../../src/forms/index.ts';
import { createBody } from './body.ts';
import { POSES } from './poses.ts';

interface Cell { motion: Motion; u: number; yaw: number; pitch: number; zoom?: number; title: string; levels?: ReturnType<typeof glow> }
export interface SheetOptions { ids: string[]; us: number[]; views: { yaw: number; pitch: number; label: string }[]; poses?: boolean; blind?: boolean; zoom?: number; w: number; h: number; columns?: number }

async function cellsOf(o: SheetOptions): Promise<{ cells: Cell[]; columns: number }> {
  const cells: Cell[] = [];
  if (o.poses) {
    for (const [name, scene] of Object.entries(POSES)) if (!o.ids.length || o.ids.includes(name)) for (const v of o.views) cells.push({ motion: () => scene(), u: 0, yaw: v.yaw, pitch: v.pitch, title: `${name}（${v.label}）`, ...(o.zoom ? { zoom: o.zoom } : {}) });
    return { cells, columns: o.columns ?? o.views.length * 3 };
  }
  for (const id of o.ids) {
    const move = await loadMove(id);
    for (const v of o.views) for (const u of o.us) {
      const own = v.label === '見本の向き', yaw = own ? move.info.view.yaw : v.yaw, pitch = own ? move.info.view.pitch : v.pitch;
      cells.push({ motion: move.at, u, yaw, pitch, zoom: o.zoom ?? 1, title: o.blind ? `u=${u}` : `${move.info.label}  ${v.label}  u=${u}`, levels: glow(move.info, 1) });
    }
  }
  return { cells, columns: o.columns ?? o.us.length };
}

async function render(o: SheetOptions): Promise<{ width: number; height: number }> {
  const { cells, columns } = await cellsOf(o), rows = Math.ceil(cells.length / columns), W = o.w * columns, H = o.h * rows;
  const canvas = document.getElementById('c') as HTMLCanvasElement, renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H); renderer.setScissorTest(true); renderer.autoClear = false;
  const stage = new Stage(), camera = new PerspectiveCamera(20, o.w / o.h, 0.1, 60), body = await createBody(), props = createProps();
  const grid = new GridHelper(4, 20, new Color('#3f6fb5'), new Color('#1c417f'));
  const sun = new DirectionalLight('#ffffff', 2.4); sun.position.set(-1.5, 3, 2.5);
  stage.add(body.object, props.object, grid, new AmbientLight('#7fb0ff', 0.5), new HemisphereLight('#cfe4ff', '#10264f', 1.1), sun);
  cells.forEach((c, i) => {
    const x = (i % columns) * o.w, y = H - (Math.floor(i / columns) + 1) * o.h, { rig, gear } = poseAt(c.motion, c.u);
    body.setFrame(rig.frame); body.setLevels(c.levels ?? {}); props.update(gear);
    const spot = frameMove(c.motion, { yaw: c.yaw, pitch: c.pitch, zoom: c.zoom ?? 1 }, o.w / o.h), at = cameraAt(spot);
    camera.position.set(at[0], at[1], at[2]); camera.lookAt(spot.target[0], spot.target[1], spot.target[2]);
    // 光は、いつもカメラの左上から
    const side = -Math.sin(((spot.yaw - 90) * Math.PI) / 180); sun.position.set(at[0] - Math.cos((spot.yaw * Math.PI) / 180) * 2.4, at[1] + 3, at[2] + side * 0 + Math.sin((spot.yaw * Math.PI) / 180) * 2.4);
    renderer.setViewport(x, y, o.w, o.h); renderer.setScissor(x + 1, y + 1, o.w - 2, o.h - 2);
    renderer.setClearColor((Math.floor(i / columns) + (i % columns)) % 2 ? '#0c2a5e' : '#0a2350'); renderer.clear(); renderer.render(stage, camera);
    const t = document.createElement('div'); t.className = 't'; t.textContent = c.title; t.style.left = `${x + 8}px`; t.style.top = `${Math.floor(i / columns) * o.h + 6}px`;
    document.getElementById('sheet')!.append(t);
  });
  return { width: W, height: H };
}
Object.assign(window, { renderSheet: render });
