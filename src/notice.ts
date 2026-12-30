// 同期の知らせ（src/sync.ts・src/legacy.ts が出すもの）の見分け。出す部品は src/react/notice.tsx
import type { Banner } from './navigation.ts';

/**
 * 通信できないだけの知らせか。記録は端末に残っていて、つながったら自動で送るので、歯車の横のしるしだけにする
 * （ジムでは、よく圏外になる。そのたびに画面をふさがない）
 */
export function isQuiet(b: Banner): boolean {
  return b.msg.startsWith('通信できないため、') || b.msg.startsWith('サーバーから読み込めませんでした。前に読み込んだ内容');
}

/** 閉じるボタンが、もう付いているか */
export function hasLater(b: Banner): boolean {
  return b.actions.some(a => a.label === 'あとで' || a.label === '閉じる');
}
