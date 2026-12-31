// 器具を描く（three を使う）。形は gear.ts のデータ（棒と箱）から作るので、ここに種目ごとの形は書かない。
// 青いガラスの体より目立たないように、暗い金属と、角に走る薄い水色の光だけで描く。
// 1つの器具の中で、見た目の同じ部品は1つのメッシュにまとめる（描く回数を減らす）
import { BoxGeometry, BufferAttribute, BufferGeometry, DoubleSide, FrontSide, Group, Matrix4, Mesh, Quaternion, ShaderMaterial, Vector3, Vector4 } from 'three';
import type { Gear, Look, Part, Rod } from './gear.ts';
import { jointIndex } from './rig.ts';
import type { JointName, RigFrame, Vec3 } from './skeleton.ts';

export interface PropsView {
  readonly object: Group;
  /** 器具を、この形・この場所にする（毎フレーム呼んでよい。形が同じなら、動かすだけ）。frame = 体の形（rig.frame）。重りや柱は、この体の手前に重なった所だけ透ける */
  update(gear: readonly Gear[], frame: RigFrame): void;
  dispose(): void;
}

// deep = 影の色、lit = 光の当たる面の色（光の量。体と同じく、あとで画面の値に直す）、edge = 角の光、rim = 輪郭の光、gloss = 映り込み、fill = 面の濃さ、
// veil = 体の手前に来たときに透ける度合い（柱などの ghost は GHOST_VEIL）
interface Finish { deep: Vec3; lit: Vec3; edge: number; rim: number; gloss: number; fill: number; veil: number }
const FINISH: Record<Look, Finish> = {
  steel: { deep: [0.012, 0.036, 0.110], lit: [0.110, 0.240, 0.520], edge: 0.35, rim: 0.30, gloss: 0.95, fill: 1, veil: 0 },
  dark: { deep: [0.0015, 0.007, 0.034], lit: [0.008, 0.040, 0.150], edge: 0.42, rim: 0.30, gloss: 0.22, fill: 1, veil: 0 },
  plate: { deep: [0.0010, 0.005, 0.026], lit: [0.006, 0.030, 0.120], edge: 0.62, rim: 0.20, gloss: 0.12, fill: 0.72, veil: 0.88 },
  pad: { deep: [0.003, 0.014, 0.070], lit: [0.012, 0.056, 0.235], edge: 0.10, rim: 0.26, gloss: 0.10, fill: 1, veil: 0 },
  cable: { deep: [0.060, 0.170, 0.420], lit: [0.200, 0.430, 0.800], edge: 0, rim: 0.20, gloss: 0.10, fill: 1, veil: 0 },
};
const GHOST_VEIL = 0.93;
/** 体のおもな骨の両端と、太さ（この幅に重なった器具を透かす）。tip = 先の関節から、さらに先の点まで（休めの姿勢の向き） */
type Bone = readonly [from: JointName, to: JointName, r: number, tip?: Vec3];
const sides = (make: (s: 'L' | 'R') => readonly Bone[]): Bone[] => [...make('L'), ...make('R')];
const ARMS = sides(s => [[`arm${s}`, `fore${s}`, 0.06], [`fore${s}`, `hand${s}`, 0.05]]);
/** 腕は最後（度合い fade を書いた部品は、腕の手前では透かさないので、その前で数えるのをやめる） */
const BONES: readonly Bone[] = [['pelvis', 'neck', 0.15], ['neck', 'head', 0.13], ...sides(s => [[`thigh${s}`, `shin${s}`, 0.09], [`shin${s}`, `foot${s}`, 0.07], [`foot${s}`, `toes${s}`, 0.06, [0, 0, 0.065]]]), ...ARMS];
const VERTEX = /* glsl */`
attribute float edge;
varying vec3 vN; varying vec3 vP; varying float vE; varying vec3 vAt;
void main() {
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  vN = normalMatrix * normal; vP = p.xyz; vE = edge; vAt = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * p;
}`;
const FRAGMENT = /* glsl */`
precision highp float;
uniform vec3 uDeep; uniform vec3 uLit; uniform float uEdge; uniform float uRim; uniform float uGloss; uniform float uFill; uniform float uVeil; uniform float uKeep;
uniform vec4 uBones[${BONES.length * 2}]; uniform int uCount; // 骨の両端（w = 太さ）と、見る骨の数
varying vec3 vN; varying vec3 vP; varying float vE; varying vec3 vAt;
// カメラから見て、この点が、体の手前に重なっている度合い（0〜1）
float overBody() {
  vec3 ray = vAt - cameraPosition;
  float far = length(ray), most = 0.0;
  ray /= far;
  for (int i = 0; i < uCount; i++) {
    vec3 a = uBones[i * 2].xyz - cameraPosition, u = uBones[i * 2 + 1].xyz - uBones[i * 2].xyz;
    float r = uBones[i * 2].w, b = dot(ray, u);
    vec3 p = a + u * clamp((b * dot(ray, a) - dot(u, a)) / max(dot(u, u) - b * b, 0.00001), 0.0, 1.0); // 視線にいちばん近い、骨の上の点
    most = max(most, (1.0 - smoothstep(r, r + 0.07, length(cross(ray, p)))) * smoothstep(-0.01, 0.03, dot(ray, p) - far));
  }
  return most;
}
void main() {
  // 角の印。形の縁では補間が 0〜1 をはみ出すので切り、1画素より細い角では、その分だけ弱める（どちらも、点々に見えるのを防ぐ）
  float e = clamp(vE, 0.0, 1.0) * min(1.0, 1.0 / max(fwidth(vE), 0.001));
  vec3 v = normalize(-vP), n = normalize(vN);
  if (dot(n, v) < 0.0) n = -n;
  float f = 1.0 - clamp(dot(n, v), 0.0, 1.0), d = dot(n, normalize(vec3(-0.40, 0.70, 0.60))) * 0.5 + 0.5;
  // 体と同じ、細長い照明の映り込み
  vec3 r = reflect(-v, n);
  float strip = smoothstep(0.42, 0.62, -r.x) * (1.0 - smoothstep(0.70, 0.92, -r.x)) * smoothstep(-0.55, 0.25, r.y)
    + 0.7 * smoothstep(0.66, 0.80, r.x) * (1.0 - smoothstep(0.86, 0.98, r.x)) * smoothstep(-0.60, 0.10, r.y) + smoothstep(0.70, 0.97, r.y);
  vec3 from = vAt - (uBones[0].xyz + uBones[1].xyz) * 0.5;
  float near = exp(-dot(from, from) * 0.55); // 体の青い光が、近くの器具を照らす
  float line = (uEdge * e * (0.30 + 0.70 * d) + uRim * pow(f, 3.0)) * (0.45 + 0.55 * near);
  vec3 c = mix(uDeep, uLit, d * d * (0.40 + 0.75 * near)) + mix(vec3(0.05, 0.28, 1.0), vec3(0.42, 0.74, 1.0), clamp(line * 1.6, 0.0, 1.0)) * line + vec3(0.40, 0.70, 1.0) * strip * uGloss * 0.30;
  float a = clamp(uFill + line * 1.7 * (1.0 - uFill), 0.0, 1.0);
  // 体の手前に重なる所だけ、面を透かす（角の線は uKeep だけ残す）
  if (uVeil > 0.0) a *= 1.0 - uVeil * (1.0 - uKeep * e) * overBody();
  gl_FragColor = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)) * a, a); // 乗算済みアルファ（体と同じ）
}`;

// ---------- 形（点・法線・角の印） ----------

/** 回転体の断面の1点: 半径・高さ・法線（外・上）・角の印 */
type Ring = readonly [r: number, y: number, nr: number, ny: number, edge: number];
function lathe(rings: readonly Ring[], n: number): BufferGeometry {
  const at: number[] = [], normal: number[] = [], edge: number[] = [], index: number[] = [];
  rings.forEach(([r, y, nr, ny, e], i) => {
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), l = Math.hypot(nr, ny);
      at.push(r * c, y, r * s); normal.push((nr / l) * c, ny / l, (nr / l) * s); edge.push(e);
      if (i && k) { const p = i * (n + 1) + k, q = p - n - 1; index.push(q - 1, p - 1, q, q, p - 1, p); }
    }
  });
  return shape(at, normal, edge, index);
}
function shape(at: ArrayLike<number>, normal: ArrayLike<number>, edge: ArrayLike<number>, index: ArrayLike<number>): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(at), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(normal), 3));
  g.setAttribute('edge', new BufferAttribute(Float32Array.from(edge), 1)); g.setIndex(new BufferAttribute(Uint32Array.from(index), 1));
  return g;
}
/** 角を丸めた円柱。e = 角の丸み（r なら半球） */
function tube(r: number, length: number, e: number): BufferGeometry {
  const h = length / 2, ball = e > r * 0.9;
  const top = [0, 1, 2, 3, 4].map((i): Ring => { const a = (i / 4) * (Math.PI / 2); return [r - e + e * Math.cos(a), h - e + e * Math.sin(a), Math.cos(a), Math.sin(a), ball ? 0 : [0, 0.5, 1, 0.5, 0][i]!]; });
  const half: Ring[] = [[r, h - e, 1, 0, 0], ...top, [0, h, 0, 1, 0]];
  return lathe([...half.map(([a, y, nr, ny, k]): Ring => [a, -y, nr, -ny, k]).reverse(), ...half], r > 0.1 ? 64 : r > 0.03 ? 32 : 16);
}
/** 重り: 縁が厚く、内側がくぼみ、真ん中に輪がある円板 */
function plate(r: number, length: number): BufferGeometry {
  const h = length / 2, e = 0.006, lip = r * 0.13, hub = Math.min(0.056, r * 0.46), low = h * 0.6;
  const half: Ring[] = [
    [r, h - e, 1, 0, 0.12], [r, h - e, 1, 0, 1], [r - e * 0.3, h - e * 0.3, 1, 1, 1], [r - e, h, 0, 1, 1], [r - e * 1.6, h, 0, 1, 0.16],
    [r - lip, h, 0, 1, 0.16], [r - lip, h, -1, 1, 0.75], [r - lip - 0.007, low, -1, 1, 0.75], [r - lip - 0.009, low, 0, 1, 0],
    [hub + 0.008, low, 0, 1, 0], [hub + 0.006, low, 1, 1, 0.6], [hub, h * 0.9, 1, 1, 0.6], [hub - 0.002, h * 0.9, 0, 1, 0.1], [0.02, h * 0.9, 0, 1, 0.1],
  ];
  return lathe([...half.map(([a, y, nr, ny, k]): Ring => [a, -y, nr, -ny, k]).reverse(), ...half], 72);
}
/** 角を丸めた箱: 細かく分けた立方体の点を、角の丸みの上へ動かす。fine = 丸みの細かさ */
function rounded(size: Vec3, round: number, fine: number): BufferGeometry {
  const n = fine * 2 + 1, cube = new BoxGeometry(1, 1, 1, n, n, n), from = cube.getAttribute('position'), v = new Vector3();
  const at: number[] = [], normal: number[] = [], edge: number[] = [];
  for (let i = 0; i < from.count; i++) {
    const p = [from.getX(i), from.getY(i), from.getZ(i)], side = p.map(Math.sign);
    v.set(...p.map((x, k) => x - (side[k]! * 0.5) / n) as [number, number, number]).normalize();
    at.push(...size.map((s, k) => side[k]! * (s / 2 - round) + v.getComponent(k) * round)); normal.push(v.x, v.y, v.z);
    edge.push(Math.min(1, (1 - Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z))) * 3.5));
  }
  return shape(at, normal, edge, cube.index!.array);
}
const lengthOf = (p: Rod): number => Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1], p.to[2] - p.from[2]) + (p.round ? p.r * 2 : 0);
function shapeOf(p: Part): BufferGeometry {
  if (p.shape === 'box') return rounded(p.size, Math.min(...p.size) * (p.look === 'pad' ? 0.36 : 0.18), p.look === 'pad' ? 4 : 2);
  const length = lengthOf(p);
  return p.look === 'plate' ? plate(p.r, length) : tube(p.r, length, p.round ? p.r : p.look === 'pad' ? Math.min(p.r * 0.3, length / 2) : Math.min(p.r * 0.3, 0.007, length / 3));
}

const UP = new Vector3(0, 1, 0), ONE = new Vector3(1, 1, 1);
/** 部品の置き場所（stretch なら、長さと太さも伸び縮みで決める） */
function matrixOf(p: Part, stretch = false): Matrix4 {
  const m = new Matrix4(), q = new Quaternion();
  if (p.shape === 'box') return m.compose(new Vector3(...p.at), p.q ? q.set(...p.q) : q, ONE);
  const a = new Vector3(...p.from), b = new Vector3(...p.to), mid = a.clone().add(b).multiplyScalar(0.5), d = b.sub(a), length = d.length();
  if (length > 1e-6) q.setFromUnitVectors(UP, d.divideScalar(length));
  return m.compose(mid, q, stretch ? new Vector3(p.r, Math.max(length, 1e-5), p.r) : ONE);
}
/** 部品を、置いた形のまま1つにまとめる */
function merge(parts: readonly Part[]): BufferGeometry {
  const at: number[] = [], normal: number[] = [], edge: number[] = [], index: number[] = [], v = new Vector3();
  for (const p of parts) {
    const g = shapeOf(p), m = matrixOf(p), base = edge.length, a = g.getAttribute('position'), n = g.getAttribute('normal'), e = g.getAttribute('edge');
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(m); at.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).transformDirection(m); normal.push(v.x, v.y, v.z); edge.push(e.getX(i));
    }
    for (const i of g.index!.array) index.push(base + i);
  }
  return shape(at, normal, edge, index);
}

// ---------- 描く ----------

/** 形（大きさ・見た目）が同じかどうかの目印。棒の長さは変わってよい（ケーブル） */
const seen = (p: Part): string => `${p.look}${p.fade ?? (p.ghost || p.veil ? '~' : '')}`; // ~ = 体の手前に来たら透ける、数字 = その度合い
const kind = (p: Part): string => (p.shape === 'box' ? `b${seen(p)}${p.size.join()}` : `r${seen(p)}${p.r}${!!p.round}`);
const sameKinds = (a: readonly Part[], b: readonly Part[]): boolean => a.length === b.length && a.every((p, i) => kind(p) === kind(b[i]!));
const near = (a: readonly number[] = [], b: readonly number[] = []): boolean => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]!) < 1e-5);
/** 置き場所まで同じか */
const samePlace = (a: Part, b: Part): boolean => (a.shape === 'rod' && b.shape === 'rod' ? near(a.from, b.from) && near(a.to, b.to) : a.shape === 'box' && b.shape === 'box' && near(a.at, b.at) && near(a.q, b.q));

export function createProps(): PropsView {
  const object = new Group(), uBones = { value: BONES.flatMap(() => [new Vector4(), new Vector4()]) }, materials = new Map<string, ShaderMaterial>();
  const at = new Vector3(), turn = new Quaternion();
  const follow = ({ p, q }: RigFrame): void => BONES.forEach(([a, b, r, tip], i) => {
    const m = jointIndex(a) * 3, n = jointIndex(b);
    uBones.value[i * 2]!.set(p[m]!, p[m + 1]!, p[m + 2]!, r);
    if (tip) at.set(...tip).applyQuaternion(turn.fromArray(q, n * 4)); else at.set(0, 0, 0);
    uBones.value[i * 2 + 1]!.set(p[n * 3]! + at.x, p[n * 3 + 1]! + at.y, p[n * 3 + 2]! + at.z, 0);
  });
  const material = (p: Part): ShaderMaterial => {
    const key = seen(p), f = FINISH[p.look], glass = f.fill < 1, veil = p.fade ?? (p.ghost || p.veil ? GHOST_VEIL : f.veil);
    let m = materials.get(key);
    if (!m) materials.set(key, m = new ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, side: glass ? DoubleSide : FrontSide, transparent: glass || veil > 0, depthWrite: !glass, premultipliedAlpha: true,
      uniforms: { uBones, uDeep: { value: f.deep }, uLit: { value: f.lit }, uEdge: { value: f.edge }, uRim: { value: f.rim }, uGloss: { value: f.gloss }, uFill: { value: f.fill }, uVeil: { value: veil }, uKeep: { value: glass ? 0.72 : 0 }, uCount: { value: BONES.length - (p.fade === undefined ? 0 : ARMS.length) } },
    }));
    return m;
  };
  const meshOf = (g: BufferGeometry, p: Part): Mesh => {
    const look = material(p), m = new Mesh(g, look);
    m.frustumCulled = false; m.renderOrder = p.look === 'plate' ? 5 : look.transparent ? 4 : 0; // 透けるものは、体の皮ふのあとに描く
    if (p.fade === 0) m.layers.set(1); // 床に敷くものは、影を落とさない
    return m;
  };
  /** changed = 部品どうしの位置が変わった（種目を替えたときなど）。loose = 続けて変わる器具（ケーブル・ロープ）。まとめずに、部品ごとに動かす */
  interface Item { group: Group; parts: readonly Part[]; changed: boolean; loose: boolean }
  let items: Item[] = [];
  const clear = (item: Item): void => { for (const m of item.group.children) (m as Mesh).geometry.dispose(); item.group.removeFromParent(); };
  function build(parts: readonly Part[], loose: boolean): Item {
    const group = new Group();
    if (loose) for (const p of parts) group.add(meshOf(p.shape === 'rod' ? tube(1, 1, 0.001) : shapeOf(p), p));
    else {
      const sets = new Map<string, Part[]>();
      parts.forEach((p, i) => { const key = p.look === 'plate' ? `${i}` : seen(p), set = sets.get(key); if (set) set.push(p); else sets.set(key, [p]); }); // 円板は透けるので、1枚ずつ（奥から順に描かれるように）
      for (const set of sets.values()) {
        const one = set.length === 1 ? set[0]! : null, m = meshOf(one ? shapeOf(one) : merge(set), set[0]!);
        if (one) { m.matrixAutoUpdate = false; m.matrix.copy(matrixOf(one)); }
        group.add(m);
      }
    }
    object.add(group);
    if (loose) place(group, parts);
    return { group, parts, changed: false, loose };
  }
  const place = (group: Group, parts: readonly Part[]): void => parts.forEach((p, i) => { const m = group.children[i]!; m.matrixAutoUpdate = false; m.matrix.copy(matrixOf(p, p.shape === 'rod')); });

  return {
    object,
    update(gear, frame) {
      follow(frame);
      items.splice(gear.length).forEach(clear);
      gear.forEach((g, i) => {
        let item = items[i];
        if (!item || (item.parts !== g.parts && !sameKinds(item.parts, g.parts))) { if (item) clear(item); item = items[i] = build(g.parts, false); }
        else if (item.parts === g.parts) item.changed = false; // 種目を替えただけで、続けては変わっていない
        else {
          if (item.loose) place(item.group, g.parts);
          else if (!g.parts.every((p, k) => samePlace(p, item!.parts[k]!))) { clear(item); item = items[i] = { ...build(g.parts, item.changed), changed: true }; }
          item.parts = g.parts;
        }
        item.group.position.set(...(g.at ?? [0, 0, 0] as const)); item.group.quaternion.set(...(g.q ?? [0, 0, 0, 1] as const));
      });
    },
    dispose() { items.forEach(clear); items = []; object.removeFromParent(); materials.forEach(m => m.dispose()); },
  };
}
