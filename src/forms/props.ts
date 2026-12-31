// 器具を描く（three を使う）。形は gear.ts のデータ（棒と箱）から作るので、ここに種目ごとの形は書かない。
// 青いガラスの体より目立たないように、暗い金属と、縁の薄い水色の光だけで描く
import { BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, LatheGeometry, Mesh, Quaternion, ShaderMaterial, Vector2, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Gear, Look, Part, Rod } from './gear.ts';

export interface PropsView {
  readonly object: Group;
  /** 器具を、この形・この場所にする（毎フレーム呼んでよい。形が同じなら、動かすだけ） */
  update(gear: readonly Gear[]): void;
  /** 光のにじみを描く回（熱だけを描く）では true にする。形は奥を隠すが、色は出さない */
  glowOnly(on: boolean): void;
  dispose(): void;
}

// base = 地の色、light = 明るい面の色、rim = 縁の光の強さ、shine = 光沢、alpha = 透け具合
const LOOKS: Record<Look, { base: string; light: string; rim: number; shine: number; alpha: number }> = {
  steel: { base: '#24344f', light: '#8fa9cc', rim: 0.75, shine: 0.55, alpha: 1 },
  dark: { base: '#0a1730', light: '#2a4168', rim: 0.6, shine: 0.16, alpha: 1 },
  plate: { base: '#0b1c3d', light: '#345384', rim: 0.95, shine: 0.12, alpha: 0.4 },
  pad: { base: '#0c1c3e', light: '#2c4678', rim: 0.42, shine: 0.04, alpha: 1 },
  cable: { base: '#3d5a86', light: '#a9c6ec', rim: 0.4, shine: 0.1, alpha: 1 },
};
const VERTEX = /* glsl */`
varying vec3 vN; varying vec3 vP;
void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vP = p.xyz; gl_Position = projectionMatrix * p; }`;
const FRAGMENT = /* glsl */`
precision highp float;
uniform vec3 uBase; uniform vec3 uLight; uniform float uRim; uniform float uShine; uniform float uAlpha; uniform float uGlowOnly;
varying vec3 vN; varying vec3 vP;
void main() {
  vec3 v = normalize(-vP), n = normalize(vN);
  if (dot(n, v) < 0.0) n = -n;
  vec3 key = normalize(vec3(-0.40, 0.70, 0.60));
  float d = clamp(dot(n, key) * 0.5 + 0.5, 0.0, 1.0), edge = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.6);
  float gloss = pow(clamp(dot(n, normalize(key + v)), 0.0, 1.0), 36.0) * uShine;
  vec3 c = mix(uBase, uLight, d * d * 0.75) + vec3(0.42, 0.68, 1.0) * edge * uRim * 0.62 + vec3(0.75, 0.88, 1.0) * gloss;
  float a = clamp(uAlpha + edge * uRim * 0.6 * (1.0 - uAlpha) + gloss, 0.0, 1.0);
  gl_FragColor = uGlowOnly > 0.5 ? vec4(0.0, 0.0, 0.0, uAlpha < 1.0 ? 0.0 : 1.0) : vec4(c * a, a); // 乗算済みアルファ（体と同じ）
}`;

/** 円板・太い円柱: 角を少し丸めた、回転体 */
function puck(r: number, length: number): BufferGeometry {
  const e = Math.min(0.006, length * 0.25, r * 0.25), h = length / 2;
  return new LatheGeometry([new Vector2(0, -h), new Vector2(r - e, -h), new Vector2(r - e * 0.3, -h + e * 0.3), new Vector2(r, -h + e), new Vector2(r, h - e), new Vector2(r - e * 0.3, h - e * 0.3), new Vector2(r - e, h), new Vector2(0, h)], 48);
}

export function createProps(): PropsView {
  const object = new Group(), glow = { value: 0 };
  const looks = Object.fromEntries(Object.entries(LOOKS).map(([k, l]) => [k, new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, side: l.alpha < 1 ? DoubleSide : 0, transparent: l.alpha < 1, depthWrite: l.alpha === 1, premultipliedAlpha: true,
    // 色は、画面に出る値のまま計算する（体の見た目のプログラムと同じ）
    uniforms: { uBase: { value: new Color().setStyle(l.base, '') }, uLight: { value: new Color().setStyle(l.light, '') }, uRim: { value: l.rim }, uShine: { value: l.shine }, uAlpha: { value: l.alpha }, uGlowOnly: glow },
  })])) as Record<Look, ShaderMaterial>;
  const unit = new CylinderGeometry(1, 1, 1, 20), made = new Map<string, BufferGeometry>();
  const cached = (key: string, make: () => BufferGeometry): BufferGeometry => { let g = made.get(key); if (!g) made.set(key, g = make()); return g; };

  const a = new Vector3(), b = new Vector3(), up = new Vector3(0, 1, 0), turn = new Quaternion();
  const fat = (p: Rod, length: number): boolean => p.r > 0.02 && length < p.r * 6;
  function place(mesh: Mesh, p: Part): void {
    if (p.shape === 'box') {
      mesh.position.set(p.at[0], p.at[1], p.at[2]);
      if (p.q) mesh.quaternion.set(p.q[0], p.q[1], p.q[2], p.q[3]); else mesh.quaternion.identity();
      return;
    }
    a.set(p.from[0], p.from[1], p.from[2]); b.set(p.to[0], p.to[1], p.to[2]);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    b.sub(a); const length = b.length();
    if (length > 1e-6) mesh.quaternion.copy(turn.setFromUnitVectors(up, b.divideScalar(length)));
    if (!mesh.userData.fat) mesh.scale.set(p.r, Math.max(length, 1e-5), p.r);
  }
  function build(p: Part): Mesh {
    let mesh: Mesh;
    if (p.shape === 'box') {
      const [x, y, z] = p.size, round = Math.min(x, y, z) * (p.look === 'pad' ? 0.36 : 0.16);
      mesh = new Mesh(cached(`b${x},${y},${z},${round}`, () => new RoundedBoxGeometry(x, y, z, 3, round)), looks[p.look]);
    } else {
      const length = Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1], p.to[2] - p.from[2]), f = fat(p, length);
      mesh = new Mesh(f ? cached(`p${p.r.toFixed(4)},${length.toFixed(4)}`, () => puck(p.r, length)) : unit, looks[p.look]);
      mesh.userData.fat = f;
    }
    mesh.frustumCulled = false;
    if (p.look === 'plate') mesh.renderOrder = 5; // 半透明の重りは、体の皮ふのあとに描く
    place(mesh, p);
    return mesh;
  }

  /** 形（大きさ・見た目）が同じかどうかの目印。棒の長さは変わってよい（ケーブル） */
  const shapeKey = (parts: readonly Part[]): string => parts.map(p => (p.shape === 'box' ? `b${p.look}${p.size.join()}` : `r${p.look}${p.r}`)).join('|');
  let items: { group: Group; parts: readonly Part[]; key: string }[] = [];
  return {
    object,
    update(gear) {
      if (items.length !== gear.length || gear.some((g, i) => items[i]!.parts !== g.parts && items[i]!.key !== shapeKey(g.parts))) {
        object.clear();
        items = gear.map(g => { const group = new Group(); group.add(...g.parts.map(build)); object.add(group); return { group, parts: g.parts, key: shapeKey(g.parts) }; });
      }
      gear.forEach((g, i) => {
        const item = items[i]!;
        if (item.parts !== g.parts) { item.parts = g.parts; g.parts.forEach((p, k) => place(item.group.children[k] as Mesh, p)); }
        if (g.at) item.group.position.set(g.at[0], g.at[1], g.at[2]); else item.group.position.set(0, 0, 0);
        if (g.q) item.group.quaternion.set(g.q[0], g.q[1], g.q[2], g.q[3]); else item.group.quaternion.identity();
      });
    },
    glowOnly(on) { glow.value = on ? 1 : 0; },
    dispose() { object.clear(); object.removeFromParent(); unit.dispose(); made.forEach(g => g.dispose()); Object.values(looks).forEach(m => m.dispose()); },
  };
}
