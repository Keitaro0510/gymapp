// 脊柱起立筋（背骨の両わきを、骨盤から背中へ縦に走る2本）の場所。
// 体のもとのデータでは、広背筋の腱の膜と僧帽筋の下に隠れていて、外から見える面がない。だから、体のデータ（glb）には番号を付けず、
// 休めの姿勢の場所から「ここは、どれだけ脊柱起立筋の上か」を計算して、上をおおう面を光らせる。glb を作り直しても、直さなくてよい。
// 形は、BodyParts3D の最長筋・腸肋筋・棘筋を後ろから見た輪郭をもとに、いちばん太い腰を中心にして、上は肩甲骨の間へ細く消した。
// 座標は体のデータのもの（m。x は右が−、y は上、z は前が＋）

/** 下から順に、高さと、そこでの内側の縁・外側の縁（背骨からの距離）・濃さ。間は直線でつなぐ */
const ROWS = [
  [0.875, 0.0040, 0.010, 0],    // 仙骨
  [0.905, 0.0050, 0.022, 0.9],
  [0.970, 0.0065, 0.046, 1],
  [1.030, 0.0065, 0.056, 1],    // 腰（いちばん太い）
  [1.100, 0.0065, 0.055, 1],
  [1.170, 0.0065, 0.047, 0.95],
  [1.240, 0.0070, 0.037, 0.7],
  [1.310, 0.0090, 0.026, 0],    // 肩甲骨の間
] as const;
/** 縁のぼかし（内側・外側） */
const SOFT = [0.0045, 0.009] as const;
/** これより前（お腹の側）の面は光らせない */
const BACK = [0.05, 0.075] as const;

/** 光の真ん中と広がり（右半身。左は鏡） */
export const SPINE_CENTER = [-0.028, 1.05, 0.004] as const, SPINE_SIZE = [0.024, 0.09, 0.03] as const;

const f = (v: number): string => v.toFixed(5);
const FIRST = ROWS[0], REST = ROWS.slice(1).map((r, i) => ({ from: ROWS[i]![0], rise: r[0] - ROWS[i]![0], to: [r[1], r[2], r[3]] as const }));

/** vec2 spine(vec3 p): x = どれだけ脊柱起立筋の上か（0〜1）、y = 筋の幅の中の位置（0 = 内側の縁、1 = 外側の縁） */
export const SPINE_GLSL = /* glsl */`
vec2 spine(vec3 p) {
  float x = abs(p.x);
  vec3 r = vec3(${FIRST.slice(1).map(f).join(', ')});   // 内側の縁・外側の縁・濃さ
${REST.map(({ from, rise, to }) => `  r = mix(r, vec3(${to.map(f).join(', ')}), clamp((p.y - ${f(from)}) / ${f(rise)}, 0.0, 1.0));`).join('\n')}
  float own = r.z * smoothstep(r.x - ${f(SOFT[0])}, r.x + ${f(SOFT[0])}, x) * (1.0 - smoothstep(r.y - ${f(SOFT[1])}, r.y + ${f(SOFT[1])}, x)) * (1.0 - smoothstep(${BACK.map(f).join(', ')}, p.z));
  return vec2(own, (x - r.x) / (r.y - r.x));
}`;

const unit = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number): number => { const t = unit((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** 上の spine(p).x と同じもの。押したかの判定と、引き出し線の先に使う */
export function spineAt(x: number, y: number, z: number): number {
  let [, inner, outer, strength] = FIRST as readonly [number, number, number, number];
  for (const { from, rise, to } of REST) { const t = unit((y - from) / rise); inner += (to[0] - inner) * t; outer += (to[1] - outer) * t; strength += (to[2] - strength) * t; }
  const across = Math.abs(x);
  return strength * smooth(inner - SOFT[0], inner + SOFT[0], across) * (1 - smooth(outer - SOFT[1], outer + SOFT[1], across)) * (1 - smooth(BACK[0], BACK[1], z));
}

/** 光っていないとき、押したら脊柱起立筋にする範囲: 僧帽筋の下の先（細くとがる手前）から仙骨までの高さと、背骨からの距離 */
const WAIST = { top: 1.08, bottom: 0.83, half: 0.08 } as const;
/** これより弱い光や、回復の色のこれより小さい差は、目ではほとんど分からない（body.ts の heatAmount） */
export const SEEN = 0.3;
/** 押した所での、部位の見え方。bright = 濃さ 1 のときの明るさ（その部位でない所は 0）、level = いまの濃さ */
export interface Shine { bright: number; level: number }

/**
 * 押した所で開くのは、脊柱起立筋か。ちがえば、そこにもとからある部位（own）。いま見えているほうにする。
 * 負荷の光は、明るいほうが見える。回復の色は、脊柱起立筋の所だけ塗りかえて描くので、差があれば、見えているのは脊柱起立筋。
 * どちらも光っていない・同じくらいなら、場所で決める: 僧帽筋の下の先より上は own、その下の背骨の両わきと、腰の筋肉のない白い膜は脊柱起立筋
 */
export function opensSpine(at: { x: number; y: number; z: number }, own: Shine, spine: Shine, recovery: boolean): boolean {
  const across = Math.abs(at.x), here = spineAt(Math.max(across, 0.02), at.y, at.z);   // 左右の2本の間の溝は、指より細いので、そこも入れる
  if (recovery) { if (here > 0.5 && Math.abs(spine.level - own.level) > SEEN) return true; }
  else {
    const over = own.bright * own.level, under = here * spine.bright * spine.level;
    if (Math.max(over, under) > SEEN && Math.abs(over - under) > 0.08) return under > over;
  }
  return at.y < WAIST.top && at.y > WAIST.bottom && across < WAIST.half && at.z < BACK[1] && (here > 0.5 || own.bright < SEEN);
}
