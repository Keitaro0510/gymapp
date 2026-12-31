// 種目のフォームの一覧と、種目の名前から動きを選ぶ所。画面は、このファイルと form-page.tsx だけを使う。three は読まない。
// 動き（moves/）は、フォームを開いたときに loadMove で読む
import { partOf } from '../coach/parts.ts';
import { DEFAULT_PARTS } from '../muscles.ts';
import type { Muscle } from '../muscles.ts';
import { ABS } from './list/abs.ts';
import { ARMS } from './list/arms.ts';
import { BACK } from './list/back.ts';
import { CHEST } from './list/chest.ts';
import { LEGS } from './list/legs.ts';
import { SHOULDERS } from './list/shoulders.ts';
import type { Move } from './motion.ts';
import type { FormInfo, FormSource } from './types.ts';

const SOURCES: readonly FormSource[] = [...CHEST, ...BACK, ...LEGS, ...SHOULDERS, ...ARMS, ...ABS];

/** 動きのある種目。空のうちは、「フォーム」のボタンを出さない */
export const FORM_LIST: readonly FormInfo[] = SOURCES.map(({ aliases: _, load: __, ...info }) => {
  const parts = DEFAULT_PARTS[info.label], primary = parts?.primary as Muscle;
  return { ...info, part: partOf(primary), primary, secondary: parts?.secondary ?? [] };
});

/** 名前の書き方の違い（全角と半角・大文字と小文字・空白・中黒・つなぎ棒・「ロー」と「ロウ」）をそろえる */
const plain = (name: string): string => name.normalize('NFKC').toUpperCase().replace(/[\s・\-‐–—_/]/g, '').replaceAll('ロー', 'ロウ');
const BY_NAME: ReadonlyMap<string, string> = new Map(SOURCES.flatMap(s => [s.label, ...s.aliases].map(n => [plain(n), s.id] as const)));

const KEY = 'gym:form-by-ex';
/** 種目 → 自分で選んだ動きの id（端末に覚えたもの） */
function choices(): Map<string, string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return new Map(Object.entries(v ?? {}).filter((e): e is [string, string] => typeof e[1] === 'string'));
  } catch { return new Map(); }
}

/** 名前（別の呼び方も）だけで決まる動きの id。どれにも当てはまらなければ null（違う種目を見せるよりよい） */
export const formByName = (exercise: string): string | null => BY_NAME.get(plain(exercise)) ?? null;

/** 種目名 → 動きの id。自分で選んだものがあれば、そちら */
export function formFor(exercise: string): string | null {
  const own = choices().get(exercise);
  return own !== undefined && FORM_LIST.some(f => f.id === own) ? own : formByName(exercise);
}

/** この種目で見せる動きを選ぶ（端末に覚える）。null で、名前から決める形にもどす */
export function chooseForm(exercise: string, id: string | null): void {
  const all = choices();
  if (id === null) all.delete(exercise); else all.set(exercise, id);
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(all))); } catch { /* 覚えられなくても、いまの画面では変わる */ }
}

/** 種目の動きを読む。読めなければ（圏外で初めて開いたなど）例外 */
export async function loadMove(id: string): Promise<Move> {
  const info = FORM_LIST.find(f => f.id === id), source = SOURCES.find(s => s.id === id);
  if (!info || !source) throw new Error(`この動きはありません: ${id}`);
  return { info, at: (await source.load()).at };
}
