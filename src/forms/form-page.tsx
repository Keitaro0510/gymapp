// 種目のフォームを見る画面と、開くボタン（中身は仮。計画の Task 12 で作る）
import { closeOverlay, openOverlay } from '../navigation.ts';
import { Empty, GhostButton, SubPage } from '../react/index.ts';
import { FORM_LIST } from './index.ts';

/** 種目のフォーム（全画面）。3D の体が動いて見せる */
export function FormPage({ ex }: { ex: string }) {
  return <SubPage title={ex} onClose={closeOverlay}><Empty title="作っている途中です" body="ここで、体が動いてフォームを見せます" /></SubPage>;
}

/** 「フォーム」の小さなボタン。種目の名前の横に置く。動きが1つもないうちは出ない（開発中は、置き場所がわかるように出る） */
export function FormButton({ ex, className = '' }: { ex: string; className?: string }) {
  if (!FORM_LIST.length && !import.meta.env.DEV) return null;
  return <GhostButton small icon="play" className={className} aria-label={`${ex}のフォームを見る`} onClick={() => openOverlay({ kind: 'form', ex })}>フォーム</GhostButton>;
}
