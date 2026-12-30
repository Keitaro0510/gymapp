// ± の数字（Dial）の計算。React を読まないので、Node のテストから使える

export interface DialRange { step: number; min: number; max: number }

/** 小数の誤差（0.1 + 0.2 = 0.30000000000000004）を残さない。重さも回数も、小数2けたまで */
const tidy = (v: number): number => Math.round(v * 100) / 100;

/** 1回押したあとの値。端では止まる */
export function stepValue(value: number, dir: 1 | -1, { step, min, max }: DialRange): number {
  return tidy(Math.min(max, Math.max(min, value + dir * step)));
}

/** 長押しの、次に動くまでのミリ秒。前の間隔から決める（最初は null）。少し待ってから、だんだん速くなる */
export function nextDelay(prev: number | null): number {
  if (prev === null) return 380;
  return prev > 200 ? 130 : Math.max(55, prev * .93);
}

/** 画面に出す数字。decimals を渡すと、小数のけた数をそろえる（渡さなければ、いらない 0 を付けない） */
export function formatNumber(value: number, decimals?: number): string {
  return value.toLocaleString('ja-JP', decimals === undefined
    ? { maximumFractionDigits: 2 }
    : { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
