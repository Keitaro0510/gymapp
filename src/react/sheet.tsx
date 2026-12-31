// 下から出るシート。下に引くと閉じる（中がスクロールしているときは、一番上まで戻ってから引ける）
import type { ReactNode } from 'react';
import { Drawer } from '@base-ui/react/drawer';
import { useLast, useLayer } from './layers.tsx';

/**
 * いつも置いておいて、open で開け閉めする（閉じる動きが見えるように。open のときだけ置く、はしない）。
 * footer は、いつも見えている下のボタン。中で横になぞる部品には data-base-ui-swipe-ignore="x" を付ける
 */
export function Sheet({ open, onClose, title, children, footer, label, className = '' }: {
  open: boolean; onClose(): void; title?: ReactNode; children: ReactNode; footer?: ReactNode;
  /** 題を出さないときの、読み上げの名前 */
  label?: string; className?: string;
}) {
  const { shown, onComplete } = useLayer(open, onClose);
  const last = useLast({ title, children, footer }, shown);
  return (
    <Drawer.Root open={shown} onOpenChange={o => { if (!o) onClose(); }} onOpenChangeComplete={onComplete}>
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal>
          {/* forceRender: 押した先の画面やシートの上に重ねて開いたときも、後ろを暗くする */}
          <Drawer.Backdrop className="veil" forceRender />
          <Drawer.Viewport className="sheet-view">
            <Drawer.Popup className={`sheet ${className}`} aria-label={last.title == null ? label : undefined}>
              {last.title != null && <Drawer.Title className="sheet-title">{last.title}</Drawer.Title>}
              <Drawer.Content className="sheet-body">{last.children}</Drawer.Content>
              {last.footer != null && <div className="sheet-foot">{last.footer}</div>}
              <Drawer.Close className="sr-only">閉じる</Drawer.Close>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.VirtualKeyboardProvider>
    </Drawer.Root>
  );
}
