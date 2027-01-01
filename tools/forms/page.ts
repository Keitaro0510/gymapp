// 種目の姿勢を、縦（見る向き）× 横（進み具合）に並べて描く。アプリと同じ体・器具・カメラを使う。sheet.mjs が、画面なしのブラウザで開く
import { createFormStage } from '../../src/avatar/form-stage.ts';
import { frameMove } from '../../src/forms/camera.ts';
import { loadMove } from '../../src/forms/index.ts';
import type { Aims } from '../../src/forms/light.ts';
import { glow, poseAt } from '../../src/forms/motion.ts';
import type { Motion } from '../../src/forms/motion.ts';
import type { FormInfo } from '../../src/forms/types.ts';
import { createProps } from '../../src/avatar/props.ts';
import type { JointName } from '../../src/forms/skeleton.ts';
import type { CameraSpot } from '../../src/forms/camera.ts';
import { gearCells } from './gear-poses.ts';
import { POSES } from './poses.ts';

interface Cell { motion: Motion; u: number; yaw: number; pitch: number; zoom: number; title: string; levels: ReturnType<typeof glow>; light?: Aims; /** カメラの場所（省くと、動きの全体が入る所） */ spot?: CameraSpot }
export interface SheetOptions { ids: string[]; us: number[]; views: { yaw: number; pitch: number; label: string }[]; poses: boolean; gear?: boolean | string; blind: boolean; zoom: number; look?: JointName; w: number; h: number; columns?: number }

/** 種目の id か、動きのファイル（/ で始まる場所。一覧に足す前の下書き）を読む */
async function load(id: string): Promise<{ at: Motion; view: FormInfo['view']; label: string; levels: ReturnType<typeof glow>; light?: Aims }> {
  if (id.startsWith('/')) return { at: (await import(/* @vite-ignore */ id) as { at: Motion }).at, view: { yaw: 45, pitch: 10, zoom: 1 }, label: id.replace(/^.*\/|\.ts$/g, ''), levels: {} };
  const { info, at } = await loadMove(id);
  return { at, view: info.view, label: info.label, levels: glow(info, 1), light: info.light };
}

async function cellsOf(o: SheetOptions): Promise<{ cells: Cell[]; columns: number }> {
  if (o.gear) return gearCells(o);
  if (o.poses) {
    const names = Object.keys(POSES).filter(n => !o.ids.length || o.ids.includes(n));
    return { columns: o.columns ?? o.views.length * 3, cells: names.flatMap(name => o.views.map(v => ({ motion: POSES[name]!, u: 0, yaw: v.yaw, pitch: v.pitch, zoom: o.zoom, title: `${name}（${v.label}）`, levels: {} }))) };
  }
  const cells: Cell[] = [];
  for (const id of o.ids) {
    const { at, view: own, label, levels, light } = await load(id);
    for (const v of o.views) for (const u of o.us) {
      const view = v.label === '見本の向き' ? own : { ...v, zoom: 1 };
      cells.push({ motion: at, u, yaw: view.yaw, pitch: view.pitch, zoom: view.zoom * o.zoom, title: o.blind ? `u=${u}` : `${label}  ${v.label}  u=${u}`, levels, light });
    }
  }
  return { cells, columns: o.columns ?? o.us.length };
}

const box = document.getElementById('stage')!, props = createProps();
const stage = await createFormStage(box, { reducedMotion: true, onLost() { throw new Error('3D が使えない'); } });
stage.props.add(props.object);

/** 並べた絵（PNG の data URL）を返す */
async function render(o: SheetOptions): Promise<string> {
  const { cells, columns } = await cellsOf(o), c = document.createElement('canvas'), g = c.getContext('2d')!;
  box.style.cssText = `width:${o.w}px;height:${o.h}px`; stage.resize();
  c.width = o.w * columns; c.height = o.h * Math.ceil(cells.length / columns); g.font = '13px "Hiragino Sans", sans-serif';
  for (const [i, cell] of cells.entries()) {
    const { rig, gear } = poseAt(cell.motion, cell.u), x = (i % columns) * o.w, row = Math.floor(i / columns), y = row * o.h;
    stage.setFrame(rig.frame); stage.setLevels(cell.levels); stage.aim(cell.light ?? {}); props.update(gear, rig.frame, cell.motion);
    const camera = cell.spot ?? frameMove(cell.motion, cell, o.w / o.h);
    stage.setCamera(o.look ? { ...camera, target: rig.pos(o.look) } : camera, true);
    await new Promise(done => requestAnimationFrame(done)); // 体は、この前に描かれている（先に登録した順）
    g.fillStyle = (row + (i % columns)) % 2 ? '#0c2f70' : '#0a2960'; g.fillRect(x, y, o.w, o.h);
    g.drawImage(box.querySelector('canvas')!, x, y, o.w, o.h);
    g.fillStyle = '#d9ecff'; g.fillText(cell.title, x + 8, y + 18);
    if (o.gear) { let n = 0; props.object.traverse(m => { if ('geometry' in m) n++; }); g.fillStyle = '#7fa6dc'; g.fillText(`メッシュ ${n}`, x + 8, y + o.h - 10); }
  }
  return c.toDataURL('image/png');
}
Object.assign(window, { renderSheet: render });
