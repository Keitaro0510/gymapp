// なめらかな線の計算。DOM にも React にも触れない純粋な関数だけ。
// 点と点の間を3次の曲線でつなぐ。どの点も必ず通り、上にも下にも行き過ぎない（単調な3次補間。Steffen 1990、d3 の curveMonotoneX と同じ決め方）。
// 横と縦を別々に広げても形が変わらないので、期間を替えるときは、線を作り直さずに transform だけで動かせる（line-chart.tsx）
export interface Pt { x: number; y: number }

const at = (p: readonly Pt[], i: number): Pt => p[i] as Pt;
/** 区間 i（点 i から i+1）の傾き。同じ場所に2点あれば 0 */
const rise = (p: readonly Pt[], i: number): number => {
  const h = at(p, i + 1).x - at(p, i).x;
  return h > 0 ? (at(p, i + 1).y - at(p, i).y) / h : 0;
};

/** それぞれの点を通るときの傾き。山と谷・平らな所のとなりでは 0 になるので、行き過ぎない */
export function slopes(p: readonly Pt[]): number[] {
  const n = p.length;
  if (n < 2) return p.map(() => 0);
  if (n === 2) return [rise(p, 0), rise(p, 0)];
  const m = p.map((_, i) => {
    if (i === 0 || i === n - 1) return 0;
    const a = rise(p, i - 1), b = rise(p, i);
    const ha = at(p, i).x - at(p, i - 1).x, hb = at(p, i + 1).x - at(p, i).x;
    const mean = ha + hb > 0 ? (a * hb + b * ha) / (ha + hb) : 0;
    return (Math.sign(a) + Math.sign(b)) * Math.min(Math.abs(a), Math.abs(b), Math.abs(mean) / 2);
  });
  m[0] = (3 * rise(p, 0) - (m[1] as number)) / 2;
  m[n - 1] = (3 * rise(p, n - 2) - (m[n - 2] as number)) / 2;
  return m;
}

/** 小数2けたまで。いらない 0 は付けない（パスの文字を短くする） */
const num = (v: number): string => String(Math.round(v * 100) / 100);

/** SVG のパス。1点だけなら、場所だけ（線は出ない） */
export function linePath(p: readonly Pt[]): string {
  if (!p.length) return '';
  const m = slopes(p);
  let d = `M${num(at(p, 0).x)} ${num(at(p, 0).y)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = at(p, i), b = at(p, i + 1), h = (b.x - a.x) / 3;
    d += `C${num(a.x + h)} ${num(a.y + (m[i] as number) * h)} ${num(b.x - h)} ${num(b.y - (m[i + 1] as number) * h)} ${num(b.x)} ${num(b.y)}`;
  }
  return d;
}

/** 線の下の面。base の高さで閉じる */
export function areaPath(p: readonly Pt[], base: number): string {
  if (!p.length) return '';
  return `${linePath(p)}L${num(at(p, p.length - 1).x)} ${num(base)}L${num(at(p, 0).x)} ${num(base)}Z`;
}

/**
 * 点の並び。長さ 0 の線にして、stroke-linecap="round" と vector-effect="non-scaling-stroke" で丸に見せる。
 * 横と縦を別々に広げても丸のままで、いくつあっても1つの要素で済む
 */
export const dotsPath = (p: readonly Pt[]): string => p.map(q => `M${num(q.x)} ${num(q.y)}h0`).join('');

/** 線の上の、x の所の高さ */
export function yAt(p: readonly Pt[], x: number): number {
  if (!p.length) return 0;
  let i = p.findIndex(q => q.x > x) - 1;
  if (i === -2) i = p.length - 2; // いちばん右の点か、その先
  if (i < 0) return at(p, 0).y;
  const m = slopes(p), a = at(p, i), b = at(p, i + 1), h = b.x - a.x;
  if (h <= 0) return b.y;
  const s = Math.min(1, (x - a.x) / h), r = 1 - s;
  return (1 + 2 * s) * r * r * a.y + s * r * r * h * (m[i] as number) + s * s * (3 - 2 * s) * b.y - s * s * r * h * (m[i + 1] as number);
}
