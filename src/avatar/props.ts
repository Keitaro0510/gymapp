// 器具を描く（three を使う）。形は gear.ts のデータ（棒と箱）から作るので、ここに種目ごとの形は書かない。
// 青いガラスの体より目立たないように、暗い金属と、角に走る薄い水色の光だけで描く。
// 1つの器具の中で、見た目の同じ部品は1つのメッシュにまとめる（描く回数を減らす）
import { BoxGeometry, BufferAttribute, BufferGeometry, DoubleSide, FrontSide, Group, MathUtils, Matrix4, Mesh, PerspectiveCamera, Quaternion, ShaderMaterial, Vector3 } from 'three';
import { placed } from '../forms/gear.ts';
import type { Gear, Look, Part, Rod } from '../forms/gear.ts';
import { poseAt } from '../forms/motion.ts';
import type { Motion } from '../forms/motion.ts';
import { jointIndex } from '../forms/rig.ts';
import type { JointName, RigFrame, Vec3 } from '../forms/skeleton.ts';

export interface PropsView {
  readonly object: Group;
  /**
   * 器具を、この形・この場所にする（毎フレーム呼んでよい。形が同じなら、動かすだけ）。frame = 体の形（rig.frame）。at = 種目の動き。
   * 体を隠すもの（重りの円板・背もたれ・太い柱など）は、動きの始めから終わりまでに一度でも体の手前に重なる向きから見ると、みんないっしょに、向こうの見えるガラスになる。
   * 動いている間は変わらない。向きを変えると、なめらかに変わる（at を渡さないと、いまの姿勢だけで決める）
   */
  update(gear: readonly Gear[], frame: RigFrame, at?: Motion): void;
  dispose(): void;
}

// deep = 影の色、lit = 光の当たる面の色（光の量。体と同じく、あとで画面の値に直す）、edge = 角の光、rim = 輪郭の光、gloss = 映り込み、fill = 面の濃さ
interface Finish { deep: Vec3; lit: Vec3; edge: number; rim: number; gloss: number; fill: number }
const FINISH: Record<Look, Finish> = {
  steel: { deep: [0.012, 0.036, 0.110], lit: [0.110, 0.240, 0.520], edge: 0.35, rim: 0.30, gloss: 0.95, fill: 1 },
  dark: { deep: [0.0015, 0.007, 0.034], lit: [0.008, 0.040, 0.150], edge: 0.42, rim: 0.30, gloss: 0.22, fill: 1 },
  plate: { deep: [0.0010, 0.005, 0.026], lit: [0.006, 0.030, 0.120], edge: 0.62, rim: 0.20, gloss: 0.12, fill: 0.72 },
  pad: { deep: [0.003, 0.014, 0.070], lit: [0.012, 0.056, 0.235], edge: 0.10, rim: 0.26, gloss: 0.10, fill: 1 },
  cable: { deep: [0.060, 0.170, 0.420], lit: [0.200, 0.430, 0.800], edge: 0, rim: 0.20, gloss: 0.10, fill: 1 },
};
/** 体のおもな骨の両端と、しんの太さ（体の半分くらい。器具が、体の輪郭をかすめるだけでなく、体を隠すかを見る） */
type Bone = readonly [from: JointName, to: JointName, r: number];
const sides = (make: (s: 'L' | 'R') => readonly Bone[]): Bone[] => [...make('L'), ...make('R')];
const BONES: readonly Bone[] = [['pelvis', 'neck', 0.075], ['neck', 'head', 0.065], ...sides(s => [
  [`thigh${s}`, `shin${s}`, 0.045], [`shin${s}`, `foot${s}`, 0.035], [`foot${s}`, `toes${s}`, 0.03], [`arm${s}`, `fore${s}`, 0.03], [`fore${s}`, `hand${s}`, 0.025],
])];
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
uniform vec3 uDeep; uniform vec3 uLit; uniform float uEdge; uniform float uRim; uniform float uGloss; uniform float uFill;
uniform vec3 uBody; uniform float uVeil; // 体の真ん中・ガラスになる度合い（0〜1）
varying vec3 vN; varying vec3 vP; varying float vE; varying vec3 vAt;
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
  vec3 from = vAt - uBody;
  float near = exp(-dot(from, from) * 0.55); // 体の青い光が、近くの器具を照らす
  float line = (uEdge * e * (0.30 + 0.70 * d) + uRim * pow(f, 3.0)) * (0.45 + 0.55 * near);
  vec3 c = mix(uDeep, uLit, d * d * (0.40 + 0.75 * near)) + mix(vec3(0.05, 0.28, 1.0), vec3(0.42, 0.74, 1.0), clamp(line * 1.6, 0.0, 1.0)) * line + vec3(0.40, 0.70, 1.0) * strip * uGloss * 0.30;
  float a = clamp(uFill + line * 1.7 * (1.0 - uFill), 0.0, 1.0);
  // ガラス: 面は薄い青、角の線と映り込みは残す
  a = mix(a, clamp(0.30 + line * 1.7, 0.0, 1.0), uVeil);
  c = mix(c, vec3(0.020, 0.085, 0.300), 0.5 * uVeil * (1.0 - clamp(line * 2.0, 0.0, 1.0)));
  vec3 shine = vec3(0.40, 0.70, 1.0) * (strip + pow(f, 3.0)) * 0.125 * uVeil * (1.0 - a);
  gl_FragColor = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)) * a + shine, a); // 乗算済みアルファ（体と同じ）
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
/** 角を丸めた円柱。e = 角の丸み（r なら半球）。端の面は、ほんの少しふくらませる（真っ平らだと、照明の映り込みが面の全体に一度に出て、白く光る） */
function tube(r: number, length: number, e: number): BufferGeometry {
  const h = length / 2, ball = e > r * 0.9, full = Math.PI / 2 - (ball ? 0 : 0.9);
  const top = [0, 1, 2, 3, 4].map((i): Ring => { const a = (i / 4) * full; return [r - e + e * Math.cos(a), h - e + e * Math.sin(a), Math.cos(a), Math.sin(a), ball ? 0 : [0, 0.5, 1, 0.5, 0][i]!]; });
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

// ---------- 体の手前に重なるか ----------

/** 体の手前に来ると、ガラスになるもの。動く腕・レバー・握りは入れない（透かすと、体の中を通って見える） */
const wide = (p: Part): boolean => p.look === 'plate' || !!p.veil;
/** 円板と箱の、面の上の点 */
function pointsOn(p: Part): Vector3[] {
  const m = matrixOf(p), at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z).applyMatrix4(m);
  if (p.shape === 'rod') return [at(0, 0, 0), ...[0.5, 0.5, 0.9, 0.9].flatMap((r, i) => [0, 1, 2, 3, 4, 5].map(k => { const a = (k + i / 2) * Math.PI / 3; return at(r * p.r * Math.cos(a), 0, r * p.r * Math.sin(a)); }))];
  const [xs, ys, zs] = p.size.map(l => { const n = l < 0.15 ? 1 : Math.max(3, Math.round(l / 0.25)); return Array.from({ length: n }, (_, i) => ((i + 0.5) / n - 0.5) * l); }) as [number[], number[], number[]];
  return xs.flatMap(x => ys.flatMap(y => zs.map(z => at(x, y, z))));
}
/** 1つの姿勢の、体の骨の線と、ガラスになる部品ごとの点 */
interface Pose { bones: { a: Vector3; u: Vector3; r: number }[]; parts: Vector3[][] }
const poseOf = ({ p }: RigFrame, gear: readonly Gear[]): Pose => ({
  bones: BONES.map(([from, to, r]) => { const a = new Vector3().fromArray(p, jointIndex(from) * 3); return { a, u: new Vector3().fromArray(p, jointIndex(to) * 3).sub(a), r }; }),
  parts: gear.flatMap(g => placed(g).filter(p => p.look === 'plate' || (p.shape === 'box' && p.veil === true)).map(pointsOn)), // 棒（案内棒・滑車）は、まわりの柱に合わせるだけで、数えない
});
const on = new Vector3(), STEP = [5, 8] as const, NEAR = 2.8;
/** eye から見て、体を隠す度合い（0〜1）。部品ごとに、面のうち体に重なる割合を数え、いちばん大きいもので決める。4% までは 0、34% からは 1 */
function hides(eye: Vector3, poses: readonly Pose[]): number {
  let most = 0.04;
  for (const { bones, parts } of poses) {
    const lines = bones.map(({ a, u, r }) => { const f = a.clone().sub(eye); return { f, u, r, ff: f.lengthSq(), fu: f.dot(u), uu: u.lengthSq() }; });
    for (const points of parts) {
      let sum = 0;
      for (const p of points) {
        const far = on.copy(p).sub(eye).length(); let hit = 0;
        on.divideScalar(far); // eye から、部品の点への向き
        for (const { f, u, r, ff, fu, uu } of lines) {
          // 骨の線（f + t・u）の、見通しの線にいちばん近い所。past = 部品の点から奥への長さ、gap = 見通しの線との間
          const df = on.dot(f), du = on.dot(u), b = fu - df * du, c = uu - du * du, t = MathUtils.clamp(-b / c, 0, 1), past = df + t * du - far;
          if (past <= -0.01) continue;
          const gap = Math.sqrt(Math.max(0, ff - df * df + t * (2 * b + t * c)));
          if (gap < r + 0.02) hit = Math.max(hit, (1 - MathUtils.smoothstep(gap, r - 0.02, r + 0.02)) * MathUtils.smoothstep(past, -0.01, 0.03));
        }
        sum += hit;
      }
      most = Math.max(most, sum / Math.max(9, points.length)); // 小さい部品（すべり止めの筋など）は、軽く数える
      if (most >= 0.34) return 1;
    }
  }
  return MathUtils.smoothstep(most, 0.04, 0.34);
}

// ---------- 描く ----------

/** 形（大きさ・見た目）が同じかどうかの目印。棒の長さは変わってよい（ケーブル） */
const seen = (p: Part): string => `${p.look}${wide(p) ? '~' : ''}${p.flat ? '_' : ''}`;
const kind = (p: Part): string => (p.shape === 'box' ? `b${seen(p)}${p.size.join()}` : `r${seen(p)}${p.r}${!!p.round}`);
const sameKinds = (a: readonly Part[], b: readonly Part[]): boolean => a.length === b.length && a.every((p, i) => kind(p) === kind(b[i]!));
const near = (a: readonly number[] = [], b: readonly number[] = []): boolean => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]!) < 1e-5);
/** 置き場所まで同じか */
const samePlace = (a: Part, b: Part): boolean => (a.shape === 'rod' && b.shape === 'rod' ? near(a.from, b.from) && near(a.to, b.to) : a.shape === 'box' && b.shape === 'box' && near(a.at, b.at) && near(a.q, b.q));

export function createProps(): PropsView {
  const object = new Group(), materials = new Map<string, ShaderMaterial>(), uBody = { value: new Vector3() }, uVeil = { value: 0 }, solid = { value: 0 };
  let poses: Pose[] = [], known: Motion | undefined, away = 0;
  const middle = new Vector3(), eye = new Vector3(), last = new Vector3(), counted = new Map<number, number>();
  /** 体を隠す度合いを、横 5 度・縦 8 度ごとの向きで一度だけ数えて覚えておき、いまの向きの近くのものをならす。指で回しても、急に切りかわらない */
  const lookFrom: Mesh['onBeforeRender'] = (_renderer, _scene, camera) => {
    if (!(camera instanceof PerspectiveCamera) || last.equals(eye.setFromMatrixPosition(camera.matrixWorld))) return; // 床の影は、ほかのカメラで描く
    last.copy(eye);
    const { x, y, z } = eye.sub(middle), d = eye.length(), turn = MathUtils.radToDeg(Math.atan2(x, z)) / STEP[0], tilt = MathUtils.radToDeg(Math.asin(y / d)) / STEP[1];
    if (Math.abs(d - away) > away * 0.15) { away = d; counted.clear(); } // 寄せたとき
    let sum = 0, all = 0;
    for (const row of [Math.floor(tilt), Math.floor(tilt) + 1]) for (let i = Math.ceil(turn - NEAR); i < turn + NEAR; i++) {
      const w = (NEAR - Math.abs(i - turn)) * (1 - Math.abs(row - tilt)), column = MathUtils.euclideanModulo(i, 360 / STEP[0]), key = row * 1000 + column;
      if (!counted.has(key)) counted.set(key, hides(eye.setFromSphericalCoords(away, MathUtils.degToRad(90 - row * STEP[1]), MathUtils.degToRad(column * STEP[0])).add(middle), poses));
      sum += w * counted.get(key)!; all += w;
    }
    uVeil.value = Math.min(1, (sum / all) * 1.25);
  };
  const material = (p: Part): ShaderMaterial => {
    const key = seen(p), f = FINISH[p.look], disc = p.look === 'plate';
    let m = materials.get(key);
    if (!m) materials.set(key, m = new ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, side: disc ? DoubleSide : FrontSide, transparent: wide(p), depthWrite: !disc, premultipliedAlpha: true,
      uniforms: { uBody, uVeil: wide(p) ? uVeil : solid, uDeep: { value: f.deep }, uLit: { value: f.lit }, uEdge: { value: f.edge }, uRim: { value: f.rim }, uGloss: { value: f.gloss }, uFill: { value: f.fill } },
    }));
    return m;
  };
  const meshOf = (g: BufferGeometry, p: Part): Mesh => {
    const look = material(p), m = new Mesh(g, look);
    m.frustumCulled = false; m.renderOrder = p.look === 'plate' ? 5 : look.transparent ? 4 : 0; // 透けるものは、体の皮ふのあとに描く
    if (p.flat) m.layers.set(1); // 床に敷くものは、影を落とさない
    if (look.transparent) m.onBeforeRender = lookFrom;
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
    update(gear, frame, at) {
      uBody.value.fromArray(frame.p, jointIndex('pelvis') * 3).lerp(on.fromArray(frame.p, jointIndex('neck') * 3), 0.5);
      if (!at || at !== known) {
        poses = at ? [0, 0.25, 0.5, 0.75, 1].map(u => { const { rig, gear: g } = poseAt(at, u); return poseOf(rig.frame, g); }) : [poseOf(frame, gear)];
        known = at; away = 0; last.x = NaN; middle.copy(uBody.value);
      }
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
