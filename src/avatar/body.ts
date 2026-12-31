// 3Dの体。形のデータ（body.glb。右半身だけ）を読み、鏡で写して全身にし、青く透けるガラスの見た目で描けるようにする。
// 今日の画面（avatar.ts）と、フォームの動き（form-stage.ts）の両方が使う。
// 部位の濃さは、部位の番号で引く uniform の配列で渡す（部位ごとにメッシュを分けない）。
// 形のデータの出典とライセンスは CREDITS.md
import {
  BufferAttribute, BufferGeometry, CustomBlending, FrontSide, Group, LessEqualDepth, Mesh, OneFactor, OneMinusSrcAlphaFactor,
  Quaternion, ShaderMaterial, Vector2, Vector3, Vector4,
} from 'three';
import type { DataTexture, InterleavedBufferAttribute, Material, Object3D, Texture } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Muscle } from '../muscles.ts';
import type { Levels } from '../coach/types.ts';
import { SPOTS } from '../forms/light.ts';
import type { Aims } from '../forms/light.ts';
import { MODEL_OFFSET } from '../forms/skeleton.ts';
import { REGIONS } from './regions.ts';
import { BONES, SKIN_GLSL, mirrorBone } from './skin.ts';
import { SPINE_CENTER, SPINE_GLSL, SPINE_SIZE } from './spine.ts';

export { REGIONS };
const N = REGIONS.length, SPINE = REGIONS.indexOf('erector');

export type Palette = 'load' | 'recovery';

// ---------- データ ----------
export interface BodyParts { muscles: BufferGeometry; core: BufferGeometry; skin: BufferGeometry }

let loading: Promise<BodyParts> | null = null;

/** 形のデータを読む。一度読んだら、画面を作り直しても使い回す（失敗したら、次はもう一度読む） */
export function loadParts(): Promise<BodyParts> {
  loading ??= readParts(new URL('./body.glb', import.meta.url).href).catch((e: unknown) => { loading = null; throw e; });
  return loading;
}

export async function readParts(url: string): Promise<BodyParts> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(url);
  gltf.scene.updateMatrixWorld(true);
  const get = (name: string): BufferGeometry => {
    const o = gltf.scene.getObjectByName(name);
    if (!(o instanceof Mesh)) throw new Error(`体のデータに ${name} がない`);
    const offset = new Vector3(), scale = new Vector3();
    o.matrixWorld.decompose(offset, new Quaternion(), scale);
    return mirror(o.geometry as BufferGeometry, scale, offset);
  };
  return { muscles: get('muscles'), core: get('core'), skin: get('skin') };
}

type Raw = Uint8Array | Int8Array | Uint16Array | Int16Array | Float32Array;

/** 右半身を x で鏡に写して、1つの全身のメッシュにする */
function mirror(g: BufferGeometry, scale: Vector3, offset: Vector3): BufferGeometry {
  const out = new BufferGeometry();
  const index = g.index;
  const n = g.getAttribute('position').count;
  if (!index) throw new Error('体のデータに面の並びがない');
  for (const [name, a] of Object.entries(g.attributes) as [string, BufferAttribute | InterleavedBufferAttribute][]) {
    if (name === 'position' || name === 'normal') {
      const o = new Float32Array(n * 6);
      for (let i = 0; i < n; i++) {
        let x = a.getX(i), y = a.getY(i), z = a.getZ(i);
        if (name === 'position') {
          x = x * scale.x + offset.x; y = y * scale.y + offset.y; z = z * scale.z + offset.z;
          if (x > -0.00012 && x < 0.0007) x = 0; // 真ん中の継ぎ目をぴったり合わせる（フォームの体の大臀筋だけは、0.8mm ずつ重ねてある）
        }
        const j = i * 3, k = (i + n) * 3;
        o[j] = x; o[j + 1] = y; o[j + 2] = z;
        o[k] = -x; o[k + 1] = y; o[k + 2] = z;
      }
      out.setAttribute(name, new BufferAttribute(o, 3));
    } else {
      const size = a.itemSize;
      const interleaved = 'isInterleavedBufferAttribute' in a;
      const src = (interleaved ? a.data.array : a.array) as Raw;
      const stride = interleaved ? a.data.stride : size, start = interleaved ? a.offset : 0;
      const o = new (src.constructor as new (length: number) => Raw)(n * 2 * size);
      for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) o[i * size + c] = o[(i + n) * size + c] = src[start + i * stride + c] ?? 0;
      // 左半身は、左の骨に付ける。接線の1つ（_grt）は、鏡で向きが逆になる（skin.ts の bend）
      if (name === '_jnt') for (let i = n * size; i < o.length; i++) o[i] = mirrorBone(o[i]!);
      if (name === '_grt') for (let i = n * size; i < o.length; i++) o[i] = -o[i]!;
      if (name === '_fix' || name === '_fxn') for (let i = n * size; i < o.length; i += size) { o[i] = -o[i]!; if (name === '_fix' && o[i + 3]) o[i + 3] = mirrorBone(o[i + 3]!); }
      out.setAttribute(name, new BufferAttribute(o, size, a.normalized));
    }
  }
  const m = index.count;
  const tri = n * 2 > 65535 ? new Uint32Array(m * 2) : new Uint16Array(m * 2);
  for (let i = 0; i < m; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    tri[i] = a; tri[i + 1] = b; tri[i + 2] = c;
    tri[m + i] = a + n; tri[m + i + 1] = c + n; tri[m + i + 2] = b + n;
  }
  out.setIndex(new BufferAttribute(tri, 1));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

/** 頂点のデータは共有したまま、入れ物だけを作る。捨てるときに、ほかの画面の分まで消さないため */
function share(g: BufferGeometry): BufferGeometry {
  const o = new BufferGeometry();
  o.setIndex(g.index);
  for (const [name, a] of Object.entries(g.attributes)) o.setAttribute(name, a);
  o.boundingBox = g.boundingBox; o.boundingSphere = g.boundingSphere;
  return o;
}

// ---------- 見た目 ----------
const COMMON = /* glsl */`
precision highp float;
uniform float uLevel[${N}];
uniform float uPulse[${N}];
uniform float uFocus[${N}];
uniform float uFlash[${N}];   // 自己ベストの光の強さ
uniform float uWave[${N}];    // 自己ベストの光の帯が、部位のどこまで来たか（下から上へ。部位の広がりの倍数）
uniform vec3 uCenter[${N}];   // 部位の中心（右半身。左は鏡）
uniform vec3 uSigma[${N}];    // 部位の広がり
uniform vec4 uAim[${N}];      // x・y=左・右の強さの倍率 z=中心から遠い所に残る明るさ w=中心で足す明るさ
uniform float uFocusOn;
uniform float uRecovery;      // 0=負荷の色 1=回復の色
uniform float uTime;

// 温度 → 熱の色。だいだいから、中心は明るいクリーム色へ
vec3 heatColor(float e) {
  vec3 c = mix(vec3(0.88, 0.25, 0.10), vec3(0.93, 0.29, 0.13), smoothstep(0.20, 0.50, e));
  c = mix(c, vec3(0.99, 0.42, 0.18), smoothstep(0.55, 0.95, e));
  return mix(c, vec3(1.00, 0.80, 0.56), smoothstep(0.95, 1.36, e));
}
float heatAmount(float e) { return smoothstep(0.23, 0.78, e); }
`;

/**
 * フォームだけの、縁の光。今日の画面より体が小さく、手足の細い所では光る帯が1画素より細くなって、線が点々に途切れる（動くとちらつく）。
 * 縁の近くでは、面の向き facing の2乗 s が、縁からの遠さに比例する。そこで、(1 − √s)^p を画素の幅で平均した値を、式で求める
 */
const EDGE = /* glsl */`
#ifdef SKINNED
uniform sampler2D uMask;   // 体のある所（a）を、ぼかしたもの
uniform vec2 uView;        // 画面の大きさ（画素）
varying float vEnd;        // 手足や胴の軸が、カメラの方を向いているほど 1
float area(float s, float p) { float v = 1.0 - sqrt(clamp(s, 0.0, 1.0)); return 2.0 * pow(v, p + 1.0) * (v / (p + 2.0) - 1.0 / (p + 1.0)); }
float band(float s, float w, float p) { float a = max(s - w, 0.0), b = max(s + w, a + 0.002); return (area(b, p) - area(a, p)) / (b - a); }
/** 体の輪郭から離れた、内側の重なりほど 1 */
float inner(float from, float to) { return smoothstep(from, to, texture2D(uMask, gl_FragCoord.xy / uView).a); }
#endif
`;

const HEAT_VERTEX = /* glsl */`
attribute vec4 _reg;   // x=部位 y=となりの部位 z=筋肉の番号（フォーム用の体の芯では、筋肉におおわれている度合い 0〜255） w=フォーム用の体の筋肉が、芯に溶けこむ度合い 0〜255
attribute vec4 _wgt;   // x=部位の重み y=となりの重み z=肉づき w=くぼみの暗さ（フォーム用の体の皮ふでは、z=わきの切れ目のふちほど 1、w=縁の光の強さ）
varying float vTemp;   // この場所の温度（濃さ × 中心への近さ）
varying float vCool;   // 回復の色の濃さ
varying float vPulse;
varying float vFocus;
varying vec3 vRest;    // 休めの姿勢の場所（脊柱起立筋の光に使う）
void heat() {
  vRest = position;
  int a = int(_reg.x + 0.5), b = int(_reg.y + 0.5);
  int side = position.x > 0.0 ? 0 : 1;
  float la = uLevel[a] * uAim[a][side] * (1.0 - uRecovery) + uFlash[a], lb = uLevel[b] * uAim[b][side] * (1.0 - uRecovery) + uFlash[b];
  float ha = la * _wgt.x, hb = lb * _wgt.y;
  vec3 q = vec3(-abs(position.x), position.yz);
  vec3 da = (q - uCenter[a]) / uSigma[a], db = (q - uCenter[b]) / uSigma[b];
  float ta = ha * (uAim[a].z + uAim[a].w * exp(-0.62 * dot(da, da))), tb = hb * (uAim[b].z + uAim[b].w * exp(-0.62 * dot(db, db)));
  float t = max(ta, tb) + min(ta, tb) * 0.35;
  // 部位の中を走り抜ける光の帯
  float wa = da.y + 0.35 * da.x - uWave[a], wb = db.y + 0.35 * db.x - uWave[b];
  vTemp = t + 1.5 * max(_wgt.x * exp(-3.2 * wa * wa), _wgt.y * exp(-3.2 * wb * wb));
  vCool = max(uLevel[a] * _wgt.x, uLevel[b] * _wgt.y * 0.5) * uRecovery;
  vPulse = ha >= hb ? uPulse[a] : uPulse[b];
  vFocus = uFocus[a] * smoothstep(0.05, 0.5, _wgt.x);
}
`;

/** 脊柱起立筋の光を、ほかの部位の光に重ねる。体のデータに面がないので、画素ごとに、休めの姿勢の場所から計算する（spine.ts）。光っていないときは、何も変えない */
const SPINE_LIGHT = /* glsl */`
varying float vTemp; varying float vCool; varying float vPulse; varying float vFocus; varying vec3 vRest;
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h11(i), h11(i + 1.0), f); }
${SPINE_GLSL}
void spineLight(inout float temp, inout float cool, inout float pulse, inout float focus, inout float strand) {
  float warm = uLevel[${SPINE}] * uAim[${SPINE}][vRest.x > 0.0 ? 0 : 1] * (1.0 - uRecovery) + uFlash[${SPINE}], rest = uLevel[${SPINE}] * uRecovery, on = max(max(warm, rest), uFocus[${SPINE}]);
  if (on <= 0.0 && uRecovery <= 0.0) return;
  vec2 at = spine(vRest);
  // 筋の流れは縦。光っている間だけ、広背筋の斜めの筋に重ねる。最長筋と腸肋筋の境は、少し暗い溝にする
  float s = at.y * 5.5 + (n1(vRest.y * 24.0) - 0.5) * 0.7, fine = n1(s) * 0.6 + n1(s * 2.3 + 5.0) * 0.4;
  float g = (at.y - 0.62 - 0.05 * (n1(vRest.y * 9.0) - 0.5)) / 0.075, groove = exp(-g * g);
  strand = mix(strand, fine, at.x * min(1.0, 3.0 * on));
  vec3 d = (vec3(-abs(vRest.x), vRest.yz) - uCenter[${SPINE}]) / uSigma[${SPINE}];
  float t = warm * at.x * (uAim[${SPINE}].z + uAim[${SPINE}].w * exp(-0.62 * dot(d, d))) * (0.74 + 0.30 * fine - 0.16 * groove), w = d.y + 0.35 * d.x - uWave[${SPINE}];
  if (t > temp) pulse = uPulse[${SPINE}];
  temp = max(temp, t) + min(temp, t) * 0.35 + 1.5 * at.x * exp(-3.2 * w * w);
  cool = mix(cool, rest * (0.88 + 0.24 * fine - 0.12 * groove), at.x);   // 回復の色は、重ねずに置きかえる（上の広背筋が休めていても、回復中なら暗く見える）
  focus = max(focus, uFocus[${SPINE}] * smoothstep(0.05, 0.5, at.x));
}`;

/** 頂点シェーダーでの、右の関節（o を足すと左）の回転（k = 0）と移動（k = 1） */
const bone = (name: string, k = 0): string => `boneAt(${BONES.indexOf(`${name}R`) * 2 + k} + o)`;

/** 骨で曲げるとき（フォーム）だけ、休めの姿勢の点と法線を、いまの形に動かす。部位の光は、休めの姿勢の場所で決まる */
const BEND = /* glsl */`
#ifdef SKINNED
${SKIN_GLSL}
// 腕を肩より上げると、三角筋は付け根で折りこまれて、光がすぱっと切れて見える。そのときは、いまの姿勢での三角筋の真ん中に近いほど光らせて、付け根をまたいでつなぐ（形が大きく変わった所ほど強く）
void warm(vec3 at) {
  int o = position.x > 0.0 ? ${BONES.indexOf('clavL') * 2 - BONES.indexOf('clavR') * 2} : 0;
  float up = dot(spin(${bone('arm')}, vec3(0.0, 1.0, 0.0)), spin(${bone('clav')}, vec3(0.0, 1.0, 0.0)));   // 腕を下ろすと 1、真横で 0、真上で −1 の近く
  float fold = (1.0 - smoothstep(-0.45, 0.1, up)) * (1.0 - 0.65 * smoothstep(0.35, 0.85, open));
  for (int i = ${REGIONS.indexOf('delt_front')}; i <= ${REGIONS.indexOf('delt_rear')}; i++) {
    vec3 d = (at - spin(${bone('sh2')}, uCenter[i] * vec3(-sign(position.x), 1.0, 1.0)) - ${bone('sh2', 1)}.xyz) / 0.048;
    vTemp = max(vTemp, uLevel[i] * uAim[i][position.x > 0.0 ? 0 : 1] * 1.1 * exp(-dot(d, d)) * fold);
  }
}
#else
void bend(inout vec3 p, inout vec3 n) {}
void warm(vec3 at) {}
#endif
`;

const BODY_VERTEX = /* glsl */`
${COMMON}
${HEAT_VERTEX}
${BEND}
#ifdef FIBER
attribute vec2 _fib;
#endif
varying vec3 vN; varying vec3 vP;
varying vec4 vA;       // x=筋の横方向の位置 y=縦方向の位置 z=肉づき w=くぼみの暗さ
varying float vId;
#ifdef SKINNED
varying float vEnd;
varying float vMelt;   // 筋肉の端が、芯に溶けこむ度合い（首の上・手首・手）
#endif
void main() {
  heat();
#ifdef FIBER
  vA = vec4(_fib.x * 0.25, _fib.y / 32767.0, _wgt.z, _wgt.w);
  vId = _reg.z;
#else
  vA = vec4(0.0, 0.0, 0.0, _wgt.w);
  vId = 0.0;
#ifdef SKINNED
  vA.xyz = vec3(position.z * 1000.0, abs(normal.x), _wgt.z);   // 筋肉のない広い面。x=前後の位置（mm） y=横を向いた面なら 1（縦の筋の強さ） z=その所なら 1
#endif
#endif
  vec3 at = position, nor = normal;
  bend(at, nor); warm(at);
  vec4 mv = modelViewMatrix * vec4(at, 1.0);
  vN = normalMatrix * nor; vP = mv.xyz;
  gl_Position = projectionMatrix * mv;
#ifdef SKINNED
  vEnd = abs(dot(normalize(normalMatrix * axis), normalize(mv.xyz)));
  vMelt = _reg.w / 255.0;
#endif
#if defined(SKINNED) && !defined(FIBER)
  // 筋肉にすっかりおおわれている芯は、奥行きだけ奥にあることにする。大きく曲げた所で、筋肉の上にまだらに出ないように
  vec4 back = projectionMatrix * vec4(mv.xyz * (1.0 + 0.06 * _reg.z / 255.0 / length(mv.xyz)), 1.0);
  gl_Position.z = back.z / back.w * gl_Position.w;
#endif
}`;

// 筋肉と芯
const BODY_FRAGMENT = /* glsl */`
${COMMON}
${EDGE}
${SPINE_LIGHT}
varying vec3 vN; varying vec3 vP; varying vec4 vA; varying float vId;
#ifdef SKINNED
varying float vMelt;
#endif
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(-vP);
  float strand = 0.5;
#ifdef FIBER
  // 筋の流れ: 横方向の位置から、やわらかい束の濃淡を作る（細かすぎる所では自然に消える）
  float s = vA.x + (n1(vA.y * 7.0 + vId * 3.1) - 0.5) * 0.5;
  float fw = fwidth(vA.x);
  float fa = n1(s * 0.62 + vId * 7.7), fb = n1(s * 0.21 + vId * 3.3);
  strand = mix(0.5, fa, (1.0 - smoothstep(0.45, 1.1, fw)) * 0.75);
  strand = mix(strand, fb, 0.45 * (1.0 - smoothstep(1.2, 3.0, fw)));
#endif
  float temp = vTemp, cool = vCool, pulse = vPulse, focus = vFocus;
  spineLight(temp, cool, pulse, focus, strand);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
#ifdef SKINNED
  float facing = dot(n, v), s2 = facing * abs(facing);
  float fr = band(s2, 0.6 * length(vec2(dFdx(s2), dFdy(s2))), 2.2) * (1.0 - 0.6 * smoothstep(0.5, 0.9, vEnd) * inner(0.66, 0.97));
#else
  float fr = pow(1.0 - ndv, 2.2);
#endif
  float ao = vA.w;

  // 光: 左上のやわらかい主光と、両わきの縁の光
  vec3 L1 = normalize(vec3(-0.40, 0.70, 0.60));
  float d1 = dot(n, L1) * 0.5 + 0.5;
  float side = pow(clamp(dot(n, normalize(vec3(0.9, 0.2, -0.3))), 0.0, 1.0), 1.5) + pow(clamp(dot(n, normalize(vec3(-0.9, 0.1, -0.3))), 0.0, 1.0), 1.5);
  vec3 H = normalize(L1 + v); float sp = pow(clamp(dot(n, H), 0.0, 1.0), 22.0);

  // 透けるガラスのような青: 正面は深く、縁へ向かって明るい（ここから下は、光の量で計算する）
  vec3 deep = vec3(0.003, 0.028, 0.150), mid = vec3(0.018, 0.180, 0.640), hi = vec3(0.260, 0.680, 1.000);
#ifdef FIBER
  float tint = 0.90 + 0.20 * h11(vId + 2.0);
  vec3 col = mix(deep, mid * tint, d1 * d1 * (0.45 + 0.55 * ao));
  col = mix(col, hi * 0.42, (1.0 - vA.z) * 0.22 * d1);
  col *= 0.88 + 0.24 * strand;
#ifdef SKINNED
  col = mix(col, mix(deep * 0.75, mid * 0.60, d1 * d1 * (0.4 + 0.6 * ao)), vMelt);
#endif
#else
  vec3 col = mix(deep * 0.75, mid * 0.60, d1 * d1 * (0.4 + 0.6 * ao));
#ifdef SKINNED
  // 太ももの横（腸脛靱帯）・脚の付け根・膝の皿は、筋肉のない広い面で、暗くのっぺりして見える。まわりの筋肉との明るさの差を小さくし、太ももの横には、かすかな縦の筋を入れる
  strand += vA.y * ((n1(vA.x * 0.085) - 0.5) * 0.5 + (n1(vA.x * 0.26 + 9.0) - 0.5) * 0.5 * (1.0 - smoothstep(0.8, 2.5, fwidth(vA.x))));
  col = mix(col, mix(deep, mid * 0.92, d1 * d1 * (0.45 + 0.55 * ao)) * (0.72 + 0.56 * strand), vA.z);
#endif
#endif
  col += hi * (fr * 0.50 + side * 0.10 + sp * 0.16) * (0.25 + 0.75 * ao);
  col = mix(deep * 0.45, col, 0.18 + 0.82 * ao);

  // 回復: まだの部位は暗く、休めた部位ほど明るい水色
  col *= 1.0 - 0.45 * uRecovery;
  col += hi * cool * (0.10 + 0.42 * d1 * d1 + 0.45 * fr) * (0.35 + 0.65 * ao);

  // 負荷: 内側から灯る。中心ほど明るい
  float puls = 1.0 + pulse * 0.13 * sin(uTime * 2.4);
  float e = temp * puls * (0.92 + 0.16 * strand);
  float amt = heatAmount(e);
  vec3 hc = pow(heatColor(e), vec3(2.2));
  vec3 hot = hc * (0.72 + 0.34 * ndv + 0.18 * d1) * (0.55 + 0.45 * ao) + hc * fr * 0.35 + vec3(1.0, 0.80, 0.55) * sp * 0.12;
  col.g *= 1.0 - 1.1 * amt * (1.0 - amt);               // 青と橙の間を、灰色ではなく紫みに通す
  col += vec3(0.070, 0.022, 0.0) * min(e, 0.5) * 2.0 * (0.4 + 0.6 * ndv);   // 弱い負荷は、青のまま少し暖かく
  col = mix(col, hot, amt);

  // 選んだ部位を明るく、ほかを少し沈める
  float fo = clamp(focus, 0.0, 1.0);
  col = mix(col, col * 0.50, uFocusOn * (1.0 - fo));
  col += (hi * (0.10 + fr * 0.75) * (1.0 - amt) + vec3(1.0, 0.7, 0.45) * fr * 0.4 * amt) * uFocusOn * fo;

#ifdef GLOWPASS
  gl_FragColor = vec4(heatColor(min(e, 0.9)) * max(e - 0.22, 0.0) * (0.55 + 0.45 * ndv), 1.0);
#else
  gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
#endif
}`;

// 皮ふ（ガラスの殻。正面は薄い青の膜、縁は明るい）
const SKIN_VERTEX = /* glsl */`
${COMMON}
${HEAT_VERTEX}
${BEND}
varying vec3 vN; varying vec3 vP;
#ifdef SKINNED
varying float vEnd;
varying float vOpen;   // 縁の光の強さ。しわの奥や、強く引き伸ばされた所と、データ（_wgt.w）で消してある所は 0
varying float vFront;   // 肩の前（三角筋の前の、真ん中のあたり）は 1
varying float vMatte;   // 映りこみを消す度合い（顔は、目のくぼみや頬で割れて、傷やしみに見える。腰骨の前は、うずまきに見える）
varying float vFace;    // 内側では縁とみなさない度合い（顔と、あごの角）
varying float vCut;     // わきの切れ目のふちほど 1
#endif
void main() {
  heat();
  vec3 at = position, nor = normal;
  bend(at, nor); warm(at);
#ifdef SKINNED
  vOpen = smoothstep(0.1, 0.65, open) * _wgt.w; vMatte = _reg.w / 255.0; vCut = _wgt.z;
  vFace = max(vMatte, 1.0 - smoothstep(0.026, 0.046, distance(vec3(-abs(position.x), position.yz), vec3(-0.067, 1.482, 0.104))));
  vFront = 1.0 - smoothstep(0.05, 0.09, distance(vec3(-abs(position.x), position.yz), vec3(-0.155, 1.306, 0.106)));
  // 曲げた膝の裏で、ももとふくらはぎの皮がふれ合う所は、縁の光が、白いかけらになる。膝を曲げるほど消す
  int o = position.x > 0.0 ? ${BONES.indexOf('clavL') * 2 - BONES.indexOf('clavR') * 2} : 0;
  float straight = dot(spin(${bone('shin')}, vec3(0.0, 1.0, 0.0)), spin(${bone('thigh')}, vec3(0.0, 1.0, 0.0)));   // 伸ばすと 1、直角で 0
  vOpen *= 1.0 - (1.0 - smoothstep(0.3, 0.9, straight)) * (1.0 - smoothstep(0.035, 0.08, position.z)) * (1.0 - smoothstep(0.06, 0.11, abs(position.y - 0.4)));
#endif
  vec4 mv = modelViewMatrix * vec4(at, 1.0);
  vN = normalMatrix * nor; vP = mv.xyz;
  gl_Position = projectionMatrix * mv;
#ifdef SKINNED
  vEnd = abs(dot(normalize(normalMatrix * axis), normalize(mv.xyz)));
#endif
}`;

const SKIN_FRAGMENT = /* glsl */`
${COMMON}
${EDGE}
${SPINE_LIGHT}
varying vec3 vN; varying vec3 vP;
#ifdef SKINNED
varying float vOpen; varying float vFront; varying float vMatte; varying float vFace; varying float vCut;
#endif
void main() {
  vec3 n = normalize(vN), v = normalize(-vP);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float f = 1.0 - ndv;
  float rim = pow(f, 3.4), wide = pow(f, 1.6);
#ifdef SKINNED
  float facing = dot(n, v), s2 = facing * abs(facing), step1 = length(vec2(dFdx(s2), dFdy(s2)));   // step1: 1画素で s がどれだけ変わるか
  rim = band(s2, 0.6 * step1, 3.4); wide = band(s2, 0.6 * step1, 1.6);
  float in1 = inner(0.58, 0.88), end1 = smoothstep(0.5, 0.9, vEnd);
  float face = vFace * inner(0.5, 0.64);   // 顔の内側。鼻のわきや、あごの角は面が急に曲がるので、縁とみなすと傷に見える
  rim = max(rim, 0.62 * (1.0 - face) * (1.0 - smoothstep(0.7, 2.3, s2 / max(step1, 1e-5))));   // 輪郭の線は、細い手足でも2画素ぶんの太さを保つ（1画素だと、画素の境をまたぐたびに途切れて見える）
  rim *= (1.0 - (0.55 + 0.25 * end1) * in1) * (1.0 - 0.6 * face); wide *= 1.0 - (0.35 + 0.35 * end1) * in1;   // 縁の光は、いちばん外の輪郭に。内側の重なりは、弱く
  // しわの奥や、裏返った所の光は、まぶしい線になるので弱める。わきの切れ目のふち（vCut）も、腕を上げると、体の横を下りる白い線になるので消す。
  // ただし、いちばん外の輪郭になっている所では、皮ふが折れたり伸びたりしていても、線を描く（線がないと、そこだけ別の布がはみ出したように見える）
  float crease = mix(vOpen, 1.0, vCut * (1.0 - in1)) * (1.0 - vCut * (0.35 + 0.65 * in1)) * smoothstep(-0.35, -0.05, facing + fwidth(facing));
  rim *= 0.2 + 0.8 * crease; wide *= 0.35 + 0.65 * crease;
  // 手前や奥へのびる腕や脚は、面の全体が縁のように光ってしまう。縁までの、画面の上での遠さ（m）を見積もり、遠ければ弱める。
  // 肩の前は、腕を後ろへ引くと面が細かく波打って、見積もりが三角のかけらに割れるので、弱めない
  float pixel = max(abs(dFdx(vP.x / vP.z)), 1e-6) * -vP.z;   // 1画素の大きさ（m）
  float slope = -dot(vec2(dFdx(facing), dFdy(facing)), normalize(n.xy + 1e-5)) / pixel;   // 縁へ向かって 1m 進むと、facing がどれだけ減るか
  float close = max(vFront, 1.0 - smoothstep(0.015, 0.06, max(facing, 0.0) / max(slope, 1e-3)));
  rim *= 0.35 + 0.65 * close; wide *= 0.35 + 0.65 * close;
#endif
  // スタジオの細長い照明が映り込んだような、やわらかい光沢
  vec3 r = reflect(-v, n);
  float boxL = smoothstep(0.42, 0.62, -r.x) * (1.0 - smoothstep(0.70, 0.92, -r.x)) * smoothstep(-0.55, 0.25, r.y);
  float boxR = smoothstep(0.66, 0.80, r.x) * (1.0 - smoothstep(0.86, 0.98, r.x)) * smoothstep(-0.60, 0.10, r.y);
  float top = smoothstep(0.70, 0.97, r.y);
  float gloss = boxL * 0.17 + boxR * 0.13 + top * 0.20;
#ifdef SKINNED
  gloss *= crease * (1.0 - 0.85 * vMatte);
#endif
  vec3 c = mix(vec3(0.07, 0.30, 0.82), vec3(0.70, 0.92, 1.00), smoothstep(0.05, 0.85, rim + wide * 0.35));
  float a = 0.11 + wide * 0.36 + rim * 0.85;
  float temp = vTemp, cool = vCool, pulse = vPulse, focus = vFocus, strand = 0.5;
  spineLight(temp, cool, pulse, focus, strand);
  float puls = 1.0 + pulse * 0.13 * sin(uTime * 2.4);
  float e = temp * puls;
  float w = heatAmount(e);
  c = mix(c, mix(heatColor(e), vec3(1.0, 0.84, 0.66), rim * 0.7), w * 0.92);
  a = mix(a, a * 0.80 + 0.10 * w, w);
  a *= 1.0 - 0.35 * uFocusOn * (1.0 - clamp(focus, 0.0, 1.0));
  a = clamp(a, 0.0, 1.0);
  // 乗算済みアルファ。光沢は足し算にする
  gl_FragColor = vec4(c * a + vec3(0.72, 0.90, 1.0) * gloss, clamp(a + gloss * 0.3, 0.0, 1.0));
}`;

// ---------- 体 ----------
export interface Body {
  readonly object: Group;
  readonly uniforms: BodyUniforms;
  /** 光っている部位のうち、いちばん濃い値。0 に近ければ、にじみを描かなくてよい */
  readonly hottest: number;
  /** 立ち姿の、上下の端（m） */
  readonly bounds: { bottom: number; top: number; centerZ: number };
  /** 部位を押したかの判定に使う（筋肉と芯） */
  readonly pickable: readonly Mesh[];
  /** にじみのもとを描く間だけ、熱だけの見た目に替える */
  glowOnly(on: boolean): void;
  setLevels(levels: Levels, palette: Palette, immediate: boolean): void;
  /** 部位の光を、部位のどこに・左右どちらに当てるか（フォーム）。渡さない部位は、左右同じに、部位の全体 */
  aim(aims: Aims): void;
  select(muscle: Muscle | null): void;
  /** 時間を進める。まだ描き続ける必要があれば true */
  step(seconds: number, pulse: boolean): boolean;
  dispose(): void;
}

export interface BodyUniforms {
  uLevel: { value: Float32Array };
  uPulse: { value: Float32Array };
  uFocus: { value: Float32Array };
  uFlash: { value: Float32Array };
  uWave: { value: Float32Array };
  uCenter: { value: Vector3[] };
  uSigma: { value: Vector3[] };
  uAim: { value: Vector4[] };
  uFocusOn: { value: number };
  uRecovery: { value: number };
  uTime: { value: number };
  uBone?: { value: DataTexture };
  /** 体のある所をぼかした絵と、画面の大きさ（画素）。骨で曲げるときだけ。中身は stage.ts が入れる */
  uMask?: { value: Texture | null };
  uView?: { value: Vector2 };
}

/** 部位ごとの中心と広がり（右半身）。熱が中心から灯るように見せるため */
function measure(g: BufferGeometry, centers: Vector3[], sigmas: Vector3[]): void {
  const p = g.getAttribute('position'), r = g.getAttribute('_reg'), w = g.getAttribute('_wgt');
  const n = p.count / 2;
  const sum = REGIONS.map(() => ({ n: 0, m: new Vector3(), q: new Vector3() }));
  const v = new Vector3();
  for (let i = 0; i < n; i++) {
    const o = sum[Math.round(r.getX(i))];
    if (!o || w.getX(i) < 0.5) continue;
    v.fromBufferAttribute(p, i);
    o.n++; o.m.add(v); o.q.add(v.multiply(v));
  }
  sum.forEach((o, i) => {
    if (!o.n) return;
    const m = o.m.divideScalar(o.n), q = o.q.divideScalar(o.n);
    const sd = (a: number, b: number) => Math.max(0.022, Math.sqrt(Math.max(0, a - b * b)));
    centers[i]?.copy(m);
    sigmas[i]?.set(sd(q.x, m.x), sd(q.y, m.y), sd(q.z, m.z));
  });
}

/** 部位の全体が光るときの、中心から遠い所の明るさ。中心は、どの部位も PEAK */
const WHOLE = 0.58, PEAK = 1.3;
/** 体のデータの原点（W） */
const ORIGIN = new Vector3(...MODEL_OFFSET);
/** 光の帯が、どの部位の外にもある位置 */
export const NO_WAVE = -99;
const CHANGE_SECONDS = 0.6;
const easeInOut = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

/** bones は、骨で曲げるときだけ渡す（skin.ts の表を入れたテクスチャ。中身を書きかえて needsUpdate を立てると、次に描くときに形が変わる） */
export function createBody(parts: BodyParts, bones?: DataTexture): Body {
  const uniforms: BodyUniforms = {
    uLevel: { value: new Float32Array(N) }, uPulse: { value: new Float32Array(N) }, uFocus: { value: new Float32Array(N) }, uFlash: { value: new Float32Array(N) }, uWave: { value: new Float32Array(N).fill(NO_WAVE) },
    uCenter: { value: REGIONS.map(() => new Vector3()) }, uSigma: { value: REGIONS.map(() => new Vector3(0.1, 0.1, 0.1)) }, uAim: { value: REGIONS.map(() => new Vector4(1, 1, WHOLE, PEAK - WHOLE)) },
    uFocusOn: { value: 0 }, uRecovery: { value: 0 }, uTime: { value: 0 }, ...(bones ? { uBone: { value: bones }, uMask: { value: null }, uView: { value: new Vector2(1, 1) } } : {}),
  };
  const skinned: Record<string, number> = bones ? { SKINNED: 1 } : {};
  const bodyMaterial = (fiber: boolean, glow: boolean) => new ShaderMaterial({
    uniforms: uniforms as unknown as ShaderMaterial['uniforms'], vertexShader: BODY_VERTEX, fragmentShader: BODY_FRAGMENT, side: FrontSide,
    defines: { ...skinned, ...(fiber ? { FIBER: 1 } : {}), ...(glow ? { GLOWPASS: 1 } : {}) },
  });
  const look = { muscles: bodyMaterial(true, false), core: bodyMaterial(false, false) };
  const glow = { muscles: bodyMaterial(true, true), core: bodyMaterial(false, true) };
  // 皮ふは、いちばん手前の1枚だけを見せる（先に奥行きだけを描く）
  const skinDepth = new ShaderMaterial({ uniforms: uniforms as unknown as ShaderMaterial['uniforms'], vertexShader: SKIN_VERTEX, fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }', colorWrite: false, defines: skinned });
  const skinLook = new ShaderMaterial({
    uniforms: uniforms as unknown as ShaderMaterial['uniforms'], vertexShader: SKIN_VERTEX, fragmentShader: SKIN_FRAGMENT, defines: skinned,
    transparent: true, depthWrite: false, depthFunc: LessEqualDepth,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
  });
  const materials: Material[] = [look.muscles, look.core, glow.muscles, glow.core, skinDepth, skinLook];

  const skinShape = share(parts.skin);
  const muscles = new Mesh(share(parts.muscles), look.muscles), core = new Mesh(share(parts.core), look.core);
  const skinBack = new Mesh(skinShape, skinDepth), skin = new Mesh(skinShape, skinLook);
  muscles.renderOrder = 0; core.renderOrder = 1; skinBack.renderOrder = 2; skin.renderOrder = 3;
  if (bones) for (const o of [muscles, core, skinBack, skin]) o.frustumCulled = false; // 動くと、休めの姿勢の大きさでは見切れを判断できない
  const object = new Group();
  object.add(muscles, core, skinBack, skin);
  measure(parts.muscles, uniforms.uCenter.value, uniforms.uSigma.value);
  uniforms.uCenter.value[SPINE]!.set(...SPINE_CENTER); uniforms.uSigma.value[SPINE]!.set(...SPINE_SIZE);
  const whole = REGIONS.map((_, i) => ({ at: uniforms.uCenter.value[i]!.clone(), size: uniforms.uSigma.value[i]!.clone() }));

  const box = parts.skin.boundingBox;
  const bounds = { bottom: box?.min.y ?? 0, top: box?.max.y ?? 1.72, centerZ: box ? (box.min.z + box.max.z) / 2 : 0 };

  const from = new Float32Array(N), to = new Float32Array(N), focus = new Float32Array(N);
  let progress = 1, fromRecovery = 0, toRecovery = 0, hottest = 0;
  let selected = -1;

  const level = uniforms.uLevel.value;
  function apply(t: number): void {
    hottest = 0;
    for (let i = 0; i < N; i++) {
      const v = (from[i] ?? 0) + ((to[i] ?? 0) - (from[i] ?? 0)) * t;
      level[i] = v; hottest = Math.max(hottest, v);
    }
    uniforms.uRecovery.value = fromRecovery + (toRecovery - fromRecovery) * t;
  }

  return {
    object, uniforms, bounds, pickable: [muscles, core],
    get hottest() { return hottest * (1 - uniforms.uRecovery.value) + Math.max(...uniforms.uFlash.value); },
    glowOnly(on) {
      muscles.material = on ? glow.muscles : look.muscles; core.material = on ? glow.core : look.core;
      skin.visible = skinBack.visible = !on;
    },
    setLevels(levels, palette, immediate) {
      from.set(level); fromRecovery = uniforms.uRecovery.value; toRecovery = palette === 'recovery' ? 1 : 0;
      REGIONS.forEach((r, i) => { const v = levels[r] ?? 0; to[i] = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0; });
      progress = immediate ? 1 : 0;
      if (immediate) apply(1);
    },
    aim(aims) {
      REGIONS.forEach((r, i) => {
        const { sides = [1, 1], spot } = aims[r] ?? {}, place = spot && SPOTS[spot], at = uniforms.uCenter.value[i]!, size = uniforms.uSigma.value[i]!;
        if (place) { at.set(...place.at).sub(ORIGIN); size.set(...place.size); } else { at.copy(whole[i]!.at); size.copy(whole[i]!.size); }
        const rest = place ? place.rest : WHOLE;
        uniforms.uAim.value[i]!.set(...sides, rest, PEAK - rest);
      });
    },
    select(muscle) { selected = muscle ? REGIONS.indexOf(muscle) : -1; },
    step(seconds, pulse) {
      let busy = false;
      if (progress < 1) { progress = Math.min(1, progress + seconds / CHANGE_SECONDS); apply(easeInOut(progress)); busy = true; }
      // 強い部位は、ゆっくり脈打つ
      for (let i = 0; i < N; i++) {
        const p = pulse ? Math.max(0, ((level[i] ?? 0) - 0.6) / 0.4) * (1 - uniforms.uRecovery.value) : 0;
        uniforms.uPulse.value[i] = p;
        if (p > 0) busy = true;
      }
      uniforms.uTime.value = (uniforms.uTime.value + seconds) % (Math.PI * 20);
      const k = 1 - Math.exp(-seconds * 9);
      const on = selected >= 0 ? 1 : 0;
      if (Math.abs(on - uniforms.uFocusOn.value) > 0.002) { uniforms.uFocusOn.value += (on - uniforms.uFocusOn.value) * k; busy = true; } else uniforms.uFocusOn.value = on;
      for (let i = 0; i < N; i++) {
        const t = i === selected ? 1 : 0, now = focus[i] ?? 0;
        if (Math.abs(now - t) > 0.002) { focus[i] = now + (t - now) * k; busy = true; } else focus[i] = t;
        uniforms.uFocus.value[i] = focus[i] ?? 0;
      }
      return busy;
    },
    dispose() {
      for (const o of [muscles, core, skin] as Object3D[]) (o as Mesh).geometry.dispose();
      for (const m of materials) m.dispose();
      object.clear();
    },
  };
}
