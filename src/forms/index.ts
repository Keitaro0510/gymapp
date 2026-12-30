// 種目のフォームの一覧（仮。計画の Task 12 で作る）。画面はこのファイルと form-page.tsx だけを使う。three は読まない
import type { MenuPart } from '../coach/types.ts';

/** 動きのある種目。空のうちは、「フォーム」のボタンを出さない */
export const FORM_LIST: readonly { id: string; label: string; part: MenuPart }[] = [];

/** 種目名 → 動きの id。なければ null */
export function formFor(_exercise: string): string | null { return null; }

/** この種目で見せる動きを選ぶ（端末に覚える）。null で、名前から決める形にもどす */
export function chooseForm(_exercise: string, _id: string | null): void {}
