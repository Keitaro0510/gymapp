// 確かめ用のページの中身。window.sheet() で、姿勢 × 向きを1枚に並べた絵を作る（bend.mjs が使う）
import { CylinderGeometry, Mesh, MeshStandardMaterial } from 'three';
import { createFormStage } from '../../src/avatar/form-stage.ts';
import type { FormStage } from '../../src/avatar/form-stage.ts';
import { makeFrame, restFrame, solve } from '../../src/forms/rig.ts';
import type { RigFrame, Vec3 } from '../../src/forms/skeleton.ts';
import type { Muscle } from '../../src/muscles.ts';
import { POSES } from './poses.ts';

const box = document.getElementById('stage')!, bar = document.getElementById('bar')!, query = new URLSearchParams(location.search);
const events: string[] = [];
const open = (): Promise<FormStage> => createFormStage(box, { reducedMotion: query.has('still'), onLost() { events.push('使えなくなった'); } });
let stage = await open();
const frameOf = (name: string): RigFrame => (POSES[name] ? solve(POSES[name]).frame : restFrame());
const LEVELS: Partial<Record<Muscle, number>> = { chest: 0.9, delt_front: 0.6, triceps: 0.55, lats: 0.3, glutes: 0.8, quads: 0.95, hamstrings: 0.5, biceps: 0.7 };
/** 体の真ん中（頭と骨盤と足首の範囲の真ん中） */
function middle({ p }: RigFrame): Vec3 {
  const at = [0, 15, 3].map(i => [p[i]!, p[i + 1]!, p[i + 2]!]), feet = [20, 36].map(i => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!]);
  const all = [...at, ...feet], mid = (k: number) => (Math.min(...all.map(a => a[k]!)) + Math.max(...all.map(a => a[k]!))) / 2;
  return [0, mid(1), mid(2)];
}
/** 握りを確かめるときの、太さ 28mm の棒 */
const rod = new Mesh(new CylinderGeometry(0.014, 0.014, 1.6, 24), new MeshStandardMaterial({ color: 0xc9d6e8, metalness: 0.4, roughness: 0.4 }));
rod.rotation.z = Math.PI / 2;
const paint = () => new Promise<void>(done => requestAnimationFrame(() => done()));

export interface Shot { pose: string; yaw: number; pitch?: number; distance?: number; target?: Vec3; frame?: RigFrame; /** 左右に渡した棒の、高さ y と前後 z */ rod?: [number, number] }
async function sheet(shots: Shot[], o: { width: number; height: number; columns: number; levels?: Partial<Record<Muscle, number>>; back?: string }): Promise<string> {
  box.style.cssText = `width:${o.width}px;height:${o.height}px`; stage.resize();
  const rows = Math.ceil(shots.length / o.columns), c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = o.width * o.columns; c.height = o.height * rows; g.fillStyle = o.back ?? '#0a2f70'; g.fillRect(0, 0, c.width, c.height);
  stage.setLevels(o.levels ?? {}); g.font = '13px -apple-system'; g.fillStyle = '#cfe4ff';
  for (const [i, s] of shots.entries()) {
    const f = s.frame ?? frameOf(s.pose);
    if (s.rod) { rod.position.set(0, ...s.rod); stage.props.add(rod); } else rod.removeFromParent();
    stage.setFrame(f); stage.setCamera({ yaw: s.yaw, pitch: s.pitch ?? 8, distance: (s.distance ?? 5.9) * Math.max(1, o.height / o.width), target: s.target ?? middle(f) }, true);
    await paint();
    const x = (i % o.columns) * o.width, y = Math.floor(i / o.columns) * o.height;
    g.drawImage(box.querySelector('canvas')!, x, y, o.width, o.height); g.fillText(`${s.pose} ${s.yaw}`, x + 8, y + 18);
  }
  return c.toDataURL('image/png');
}

for (const name of ['rest', ...Object.keys(POSES)]) { const b = document.createElement('button'); b.textContent = name; b.onclick = () => show(name); bar.append(b); }
function show(name: string): void { const f = frameOf(name); stage.setFrame(f); stage.setCamera({ yaw: 30, pitch: 10, distance: 5.9 * Math.max(1, box.clientHeight / box.clientWidth), target: middle(f) }); }
stage.setLevels(LEVELS); show(query.get('pose') ?? 'squat');
Object.assign(window, { sheet, show, events, frameOf, makeFrame, solve, POSES, LEVELS, async restart() { stage.dispose(); stage = await open(); stage.setLevels(LEVELS); show('squat'); } });
Object.defineProperty(window, 'stage', { get: () => stage });
document.body.dataset.ready = '1';
