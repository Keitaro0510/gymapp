// 上に短く出る知らせ（Sonner）。下に出すと、記録のボタンをじゃまするので、上に出す
import { Toaster, toast as sonner } from 'sonner';

/** 短く知らせる。action を渡すと、右にボタンが付く（元にもどす など）。stay は、押すまで消えない */
export function toast(msg: string, action?: { label: string; onClick(): void }, { stay = false }: { stay?: boolean } = {}): void {
  sonner(msg, { action, duration: stay ? Infinity : action ? 8000 : 3500 });
}

const top = 'calc(var(--safe-t) + 8px)';
/** 知らせを出す場所（アプリの枠が1つだけ置く） */
export function ToastHost() {
  return (
    <Toaster
      position="top-center" theme="dark" visibleToasts={2} containerAriaLabel="お知らせ"
      offset={{ top }} mobileOffset={{ top, left: 12, right: 12 }} toastOptions={{ unstyled: true, className: 'toast' }}
    />
  );
}
