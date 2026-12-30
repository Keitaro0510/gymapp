// 数字の入力（NumberPad）の計算。React を読まないので、Node のテストから使える

export type PadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | 'back';

export interface PadState {
  /** 打った文字。空は 0 */
  text: string;
  /** まだ何も押していない（最初の数字で、今の値と置き換える） */
  fresh: boolean;
}

const INTEGER_DIGITS = 4;
const DECIMAL_DIGITS = 2;

export const padStart = (value: number): PadState => ({ text: String(value), fresh: true });
/** 画面に出す文字 */
export const padText = (s: PadState): string => s.text || '0';
export const padValue = (s: PadState): number => Number(s.text) || 0;

export function padPress(s: PadState, key: PadKey, decimals: boolean): PadState {
  if (key === 'back') return { text: s.fresh ? '' : s.text.slice(0, -1), fresh: false };
  const text = s.fresh ? '' : s.text;
  if (key === '.') return !decimals || text.includes('.') ? { text, fresh: false } : { text: (text || '0') + '.', fresh: false };
  const [int = '', dec] = text.split('.');
  if (dec !== undefined) return { text: dec.length >= DECIMAL_DIGITS ? text : text + key, fresh: false };
  if (int.length >= INTEGER_DIGITS) return { text, fresh: false };
  return { text: int === '0' ? key : text + key, fresh: false };
}
