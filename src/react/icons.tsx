// 絵（線だけ。24×24）。足すときは、ここに1行足す
import type { ReactNode } from 'react';

const ICONS = {
  // タブ
  today: <><circle cx="12" cy="5" r="2.6" /><path d="M5 10.5c4 1.6 10 1.6 14 0M9 11.5V21M15 11.5V21M9 16h6" /></>,
  log: <path d="M8 12h8M5.5 7v10M8 5v14M16 5v14M18.5 7v10M3 10.5v3M21 10.5v3" />,
  calendar: <><rect x="4" y="5.5" width="16" height="14.5" rx="3" /><path d="M4 10.5h16M8.5 3v4M15.5 3v4" /></>,
  analysis: <path d="M3 18c4 0 4-7 8-7s4-5 10-6M3 21.5h18" />,
  gear: <><path d="M10.1 5.3L10.5 2.7L13.5 2.7L13.9 5.3L15.5 5.9L17.5 4.4L19.6 6.5L18.1 8.5L18.7 10.1L21.3 10.5L21.3 13.5L18.7 13.9L18.1 15.5L19.6 17.5L17.5 19.6L15.5 18.1L13.9 18.7L13.5 21.3L10.5 21.3L10.1 18.7L8.5 18.1L6.5 19.6L4.4 17.5L5.9 15.5L5.3 13.9L2.7 13.5L2.7 10.5L5.3 10.1L5.9 8.5L4.4 6.5L6.5 4.4L8.5 5.9Z" /><circle cx="12" cy="12" r="2.8" /></>,
  // 向き
  back: <path d="M14.5 5l-7 7 7 7" />,
  next: <path d="M9.5 5l7 7-7 7" />,
  up: <path d="M5 14.5l7-7 7 7" />,
  down: <path d="M5 9.5l7 7 7-7" />,
  turn: <path d="M5.5 9.5C3.6 10.3 2.8 11.3 3 12.5c.4 2 4.3 3.5 9 3.5s8.6-1.5 9-3.5c.4-2.2-3.7-4-9-4M14.5 5.5l-3 3 3 3" />,
  // 操作
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="M20 20l-4.8-4.8" /></>,
  trash: <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.3 11v5.5M13.7 11v5.5" />,
  edit: <path d="M4 20l1-4.2L15.8 5a2 2 0 012.8 0l.4.4a2 2 0 010 2.8L8.2 19 4 20zM13.5 7.3l3.2 3.2" />,
  more: <path strokeWidth="2.6" d="M5.5 12h.01M12 12h.01M18.5 12h.01" />,
  grip: <path strokeWidth="2.4" d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />,
  backspace: <path d="M9 5.5h11.5v13H9L3.5 12zM12.3 9.5l5 5M17.3 9.5l-5 5" />,
  share: <path d="M12 15V4M8.5 7.5L12 4l3.5 3.5M7.5 11h-2v9h13v-9h-2" />,
  external: <path d="M13.5 4.5h6v6M19.5 4.5L11 13M17.5 14v5.5h-13v-13H10" />,
  download: <path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14" />,
  upload: <path d="M12 15.5V4.5M7.5 9L12 4.5 16.5 9M5 19.5h14" />,
  refresh: <path d="M19.5 12a7.5 7.5 0 11-2.2-5.3M19.5 4v4.5H15" />,
  // もの・状態
  note: <path d="M6 3.5h12v17H6zM9 8h6M9 12h6M9 16h3.5" />,
  play: <path d="M8 5.5v13l10.5-6.5z" />,
  pause: <path d="M8.8 6v12M15.2 6v12" strokeWidth="2.4" />,
  timer: <><circle cx="12" cy="13.5" r="7" /><path d="M12 9.5v4l2.5 2M9.5 3h5M12 3v3.5" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3.5 2" /></>,
  history: <path d="M4.5 12A7.5 7.5 0 1012 4.5c-2.6 0-4.7 1.2-6.1 3M5 4v4h4M12 8v4.5l3 1.8" />,
  list: <path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" />,
  target: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><path d="M12 12h.01" /></>,
  trophy: <path d="M8 4h8v5a4 4 0 01-8 0zM8 5.5H5c0 3 1.2 4.5 3.2 4.7M16 5.5h3c0 3-1.2 4.5-3.2 4.7M12 13v4M8 20h8M9.5 20c0-2 1-3 2.5-3s2.5 1 2.5 3" />,
  flame: <path d="M12 3c.5 3.5 5 5.5 5 10.5a5 5 0 01-10 0c0-2 1-3.2 2-4.2.2 1.6 1 2.4 1.8 2.7C10.5 9 11 5.5 12 3z" />,
  heart: <path d="M12 20S4 15 4 9.3A4.3 4.3 0 0112 7a4.3 4.3 0 018 2.3C20 15 12 20 12 20z" />,
  sound: <path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4zM15.5 9a4.5 4.5 0 010 6M18 6.5a8 8 0 010 11" />,
  mute: <path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4zM16 9.5l5 5M21 9.5l-5 5" />,
  phone: <path d="M7.5 3h9A1.5 1.5 0 0118 4.5v15a1.5 1.5 0 01-1.5 1.5h-9A1.5 1.5 0 016 19.5v-15A1.5 1.5 0 017.5 3zM10.5 18h3" />,
  cloud: <path d="M7.5 18.5H17a4 4 0 00.5-8A5.5 5.5 0 006.9 9.2a4.7 4.7 0 00.6 9.3z" />,
  offline: <path d="M9 7.3a5.5 5.5 0 018.5 3.2 4 4 0 012 7M16.5 18.5h-9a4.7 4.7 0 01-.9-9.3M4 4l16 16" />,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5M12 7.7v.01" /></>,
  alert: <path d="M12 4L3 19.5h18zM12 10v4.5M12 17v.01" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

/** 線の絵。読み上げない（意味は、横の字か、ボタンの label で伝える） */
export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return <svg className="icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">{ICONS[name]}</svg>;
}
