// 仮の人型。RigFrame のとおりに曲がる（本物の体と同じ決まり: 点は、付いている関節の p + q・(v − 休めの位置) の重み付き平均に動く）。
// 太さは src/forms/shape.ts の、体のデータを輪切りにして測った値。確かめ用なので、アプリには入れない
import { BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial } from 'three';
import { MUSCLES } from '../../src/muscles.ts';
import type { Muscle } from '../../src/muscles.ts';
import type { FormBody } from '../../src/forms/body.ts';
import { REST_AXES, REST_LEFT, restOf } from '../../src/forms/skeleton.ts';
import type { JointName, RigFrame, Vec3 } from '../../src/forms/skeleton.ts';
import { jointIndex } from '../../src/forms/rig.ts';
import { handPoint, LIMBS, LIMB_FRAME, sliceCenter, trunkBack, trunkFront, trunkWeights, trunkWidth } from '../../src/forms/shape.ts';
import type { LimbName, Weights } from '../../src/forms/shape.ts';
import { addScaled, norm, scale, smooth } from '../../src/forms/math.ts';

interface Ring { c: Vec3; u: Vec3; v: Vec3; w: Weights; /** 角ばり具合（2 = 楕円） */ n?: number; tint?: (cos: number, sin: number) => Muscle | null }
const SEG = 28;

export function createMannequin(): FormBody {
  const rest: number[] = [], index: number[] = [], tint: (Muscle | null)[] = [], weights: Weights[] = [];
  /** 輪を順につないで、筒にする。flip は左右を入れかえた側 */
  function loft(rings: readonly Ring[], flip = false): void {
    const start = rest.length / 3, mirror = (v: Vec3): Vec3 => (flip ? [-v[0], v[1], v[2]] : v);
    const swap = (w: Weights): Weights => (flip ? w.map(([j, k]) => [(j.endsWith('L') ? `${j.slice(0, -1)}R` : j) as JointName, k] as const) : w);
    const put = (p: Vec3, w: Weights, t: Muscle | null): void => { rest.push(...mirror(p)); weights.push(swap(w)); tint.push(t); };
    for (const r of rings) for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = 2 / (r.n ?? 2);
      const x = Math.sign(c) * Math.abs(c) ** k, y = Math.sign(s) * Math.abs(s) ** k;
      put(addScaled(addScaled(r.c, r.u, x), r.v, y), r.w, r.tint?.(c, s) ?? null);
    }
    const first = rings[0]!, last = rings[rings.length - 1]!, a0 = rest.length / 3;
    put(first.c, first.w, null); put(last.c, last.w, null);
    // 面の表を外に向ける（輪の向きと進む向きで変わるので、体積の符号で決める）
    const tri: number[] = [];
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < SEG; i++) { const p = start + j * SEG + i, q = start + j * SEG + ((i + 1) % SEG); tri.push(p, q, p + SEG, q, q + SEG, p + SEG); }
    const end = start + (rings.length - 1) * SEG;
    for (let i = 0; i < SEG; i++) { tri.push(start + ((i + 1) % SEG), start + i, a0); tri.push(end + i, end + ((i + 1) % SEG), a0 + 1); }
    let volume = 0;
    const at = (i: number): Vec3 => [rest[i * 3]!, rest[i * 3 + 1]!, rest[i * 3 + 2]!];
    for (let i = 0; i < tri.length; i += 3) { const [a, b, c] = [at(tri[i]!), at(tri[i + 1]!), at(tri[i + 2]!)]; volume += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
    for (let i = 0; i < tri.length; i += 3) index.push(tri[i]!, tri[i + (volume > 0 ? 1 : 2)]!, tri[i + (volume > 0 ? 2 : 1)]!);
  }
  const both = (rings: readonly Ring[]): void => { loft(rings); loft(rings, true); };

  // 胴・首・頭
  const trunk: Ring[] = [];
  for (let y = 0.8; y <= 1.716; y += y < 1.44 ? 0.02 : 0.015) {
    const b = trunkBack(y), f = trunkFront(y), w = trunkWidth(y);
    trunk.push({
      c: [0, y, (b + f) / 2], u: [w * (y < 0.82 ? 0.7 : 1), 0, 0], v: [0, 0, (f - b) / 2], w: trunkWeights(y), n: y > 1.45 ? 2.1 : 2.5,
      tint: (c, s) => {
        const side = Math.abs(c);
        if (s > 0.2) return y > 1.235 && y < 1.4 ? 'chest' : y > 0.95 && y <= 1.215 && side < 0.75 ? 'abs' : null;
        if (y < 1 && y > 0.8 && s < -0.15) return 'glutes';
        if (y > 1.05 && y < 1.33 && side > 0.42 && s < 0.1) return 'lats';
        return y > 1.2 && y < 1.47 && s < -0.1 ? 'upper_back' : null;
      },
    });
  }
  loft(trunk);
  loft([[1.595, 0.004, 0.004], [1.585, 0.011, 0.012], [1.57, 0.014, 0.018], [1.56, 0.006, 0.006]].map(([y, w, d]) => ({ c: [0, y!, 0.115], u: [w!, 0, 0], v: [0, 0, d!], w: [['head', 1]] }))); // 鼻（向きが分かるように）

  const joints: Record<LimbName, (t: number) => Weights> = {
    upperArm: t => { const a = 1 - smooth(t, -0.1, 0.28), e = smooth(t, 0.82, 1.02); return [['shL', a], ['armL', 1 - a - e * 0.999], ['elbL', e * 0.999]]; },
    foreArm: t => { const e = 1 - smooth(t, -0.02, 0.18), h = smooth(t, 0.55, 1), m = smooth(t, 0.12, 0.55) - h; return [['elbL', e], ['foreL', Math.max(0, 1 - e - h - Math.max(0, m))], ['twistL', Math.max(0, m)], ['handL', h]]; },
    thigh: t => { const a = 1 - smooth(t, 0, 0.3), e = smooth(t, 0.86, 1.02); return [['hipjL', a], ['thighL', 1 - a - e * 0.999], ['kneL', e * 0.999]]; },
    shin: t => { const a = 1 - smooth(t, -0.02, 0.14), e = smooth(t, 0.93, 1.05) * 0.5; return [['kneL', a], ['shinL', 1 - a - e], ['footL', e]]; },
  };
  const colors: Record<LimbName, (t: number, c: number, s: number) => Muscle | null> = {
    upperArm: (t, _c, s) => (t < 0.4 ? (s > 0.55 ? 'delt_front' : s < -0.55 ? 'delt_rear' : 'delt_side') : t < 0.93 ? (s > 0.1 ? 'biceps' : 'triceps') : null),
    foreArm: t => (t > 0.05 && t < 0.75 ? 'forearm' : null),
    thigh: (t, _c, s) => (t < 0.12 ? (s < 0 ? 'glutes' : null) : t < 0.92 ? (s > -0.15 ? 'quads' : 'hamstrings') : null),
    shin: (t, _c, s) => (t > 0.05 && t < 0.62 && s < 0.05 ? 'calves' : null),
  };
  for (const name of Object.keys(LIMBS) as LimbName[]) {
    const f = LIMB_FRAME[name], s = LIMBS[name], rings: Ring[] = [];
    for (let k = 0; k < s.length - 1; k++) for (let i = 0; i < 4; i++) {
      const a = s[k]!, b = s[k + 1]!, m = i / 4, l = (x: number, y: number): number => x + (y - x) * m;
      const slice = { t: l(a.t, b.t), out: l(a.out, b.out), front: l(a.front, b.front), w: l(a.w, b.w), d: l(a.d, b.d) };
      rings.push({ c: sliceCenter(name, slice), u: scale(f.out, slice.w), v: scale(f.front, slice.d), w: joints[name](slice.t), tint: (c, q) => colors[name](slice.t, c, q) });
    }
    const last = s[s.length - 1]!;
    rings.push({ c: sliceCenter(name, last), u: scale(f.out, last.w), v: scale(f.front, last.d), w: joints[name](1) });
    both(rings);
  }
  // 手のひら・指4本・親指（握ると、棒を巻く）
  const ac = norm(REST_AXES.handAcross), pl = norm(REST_AXES.handPalm), hand: Weights = [['handL', 1]];
  both(([[-0.012, -0.004, 0.03, 0.023], [0.015, 0, 0.034, 0.021], [0.04, 0.003, 0.041, 0.019], [0.065, 0.002, 0.044, 0.016], [0.086, 0, 0.042, 0.0145], [0.094, 0, 0.036, 0.009]] as const).map(([a, c, w, d]) => ({ c: handPoint(a, c, 0.001), u: scale(ac, w), v: scale(pl, d), w: hand, n: 2.6 })));
  const tube = (points: readonly [Vec3, number, Weights][]): void => both(points.map(([c, r, w]) => ({ c, u: scale(ac, r), v: scale(pl, r), w })));
  for (const [c, a, l] of [[0.032, 0.084, 0.96], [0.0105, 0.088, 1.04], [-0.0105, 0.085, 1], [-0.031, 0.078, 0.8]] as const) {
    const A: Weights = [['fingAL', 1]], B: Weights = [['fingBL', 1]], half: Weights = [['fingAL', 0.5], ['fingBL', 0.5]], r = 0.0088 * (l > 0.9 ? 1 : 0.88);
    tube([[handPoint(a - 0.012, c, 0), r * 0.9, hand], [handPoint(a + 0.008, c, 0.002), r * 1.05, A], [handPoint(a + 0.03 * l, c, 0.007), r, A], [handPoint(a + 0.037 * l, c, 0.009), r * 1.02, half], [handPoint(a + 0.047 * l, c, 0.013), r * 0.96, B], [handPoint(a + 0.066 * l, c, 0.024), r * 0.9, B], [handPoint(a + 0.082 * l, c, 0.036), r * 0.8, B], [handPoint(a + 0.087 * l, c, 0.041), r * 0.4, B]]);
  }
  const T: Weights = [['thumbL', 1]], U: Weights = [['handL', 0.6], ['thumbL', 0.4]];
  tube([[handPoint(0.012, 0.014, 0.008), 0.014, U], [handPoint(0.034, 0.034, 0.017), 0.0135, T], [handPoint(0.055, 0.048, 0.027), 0.0115, T], [handPoint(0.078, 0.061, 0.038), 0.0105, T], [handPoint(0.09, 0.067, 0.045), 0.005, T]]);
  // 足（かかと → つま先。18度外を向く）
  const ax: Vec3 = [Math.sin(Math.PI / 10), 0, Math.cos(Math.PI / 10)], side: Vec3 = [ax[2], 0, -ax[0]];
  both(([[-0.125, 0.012, 0.03, 0.02], [-0.116, 0.03, 0.062, 0], [-0.085, 0.034, 0.098, 0], [-0.045, 0.036, 0.108, -0.004], [-0.005, 0.039, 0.086, -0.002], [0.035, 0.046, 0.062, 0.003], [0.065, 0.05, 0.046, 0.004], [0.09, 0.049, 0.033, 0.004], [0.11, 0.039, 0.026, 0.002], [0.122, 0.022, 0.02, -0.004], [0.126, 0.008, 0.012, -0.006]] as const).map(([s, w, h, o]) => {
    const t = smooth(s, 0.045, 0.075), c = addScaled(addScaled([0.104, h / 2, 0.041], ax, s), side, o);
    return { c, u: scale(side, w), v: [0, h / 2, 0] as Vec3, n: 2.6, w: [['footL', 1 - t], ['toesL', t]] as Weights };
  }));
  void REST_LEFT;

  // ---- 曲げる（CPU で計算。確かめ用なので、速さは気にしない） ----
  const n = rest.length / 3, geometry = new BufferGeometry(), pos = new Float32Array(rest), col = new Float32Array(n * 3);
  geometry.setAttribute('position', new BufferAttribute(pos, 3)); geometry.setAttribute('color', new BufferAttribute(col, 3)); geometry.setIndex(index);
  const links = weights.map((w, i) => { const sum = w.reduce((s, [, k]) => s + k, 0); return w.filter(([, k]) => k > 0.002).map(([j, k]) => { const r = restOf(j); return { j: jointIndex(j), k: k / sum, x: rest[i * 3]! - r[0], y: rest[i * 3 + 1]! - r[1], z: rest[i * 3 + 2]! - r[2] }; }); });
  const cold = new Color('#5f8fd6'), hot = new Color('#ff6a2b'), now: Partial<Record<Muscle, number>> = {}, c = new Color();
  const paint = (): void => { for (let i = 0; i < n; i++) { const m = tint[i], l = m ? now[m] ?? 0 : 0; c.copy(cold).lerp(hot, Math.min(1, l)).toArray(col, i * 3); } geometry.attributes.color!.needsUpdate = true; };
  paint();
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05 }), mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return {
    object: mesh,
    setFrame({ p, q }) {
      links.forEach((ls, i) => {
        let x = 0, y = 0, z = 0;
        for (const { j, k, x: a, y: b, z: d } of ls) {
          const X = q[j * 4]!, Y = q[j * 4 + 1]!, Z = q[j * 4 + 2]!, W = q[j * 4 + 3]!, tx = 2 * (Y * d - Z * b), ty = 2 * (Z * a - X * d), tz = 2 * (X * b - Y * a);
          x += k * (p[j * 3]! + a + W * tx + Y * tz - Z * ty); y += k * (p[j * 3 + 1]! + b + W * ty + Z * tx - X * tz); z += k * (p[j * 3 + 2]! + d + W * tz + X * ty - Y * tx);
        }
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      });
      geometry.attributes.position!.needsUpdate = true; geometry.computeVertexNormals();
    },
    setLevels(levels) { for (const m of MUSCLES) now[m.id] = levels[m.id] ?? 0; paint(); },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
