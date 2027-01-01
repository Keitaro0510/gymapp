// 下から出るシート。下に引くと閉じる（中がスクロールしているときは、一番上まで戻ってから引ける）
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Drawer } from '@base-ui/react/drawer';
import { useActive, useLast, useLayer } from './layers.tsx';

/** 開いた直後と、上に重ねた画面からもどった直後の、外側を押しても何も起きない時間。
    体を押した指や、速く2回押したときの2回目は、まだ上がる途中のシートや、もどってきたシートの外側に当たる */
const GUARD_MS = 400;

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
  const since = useRef(0), front = useActive();
  useLayoutEffect(() => { if (shown && front) since.current = performance.now(); }, [shown, front]);
  const justOpened = (): boolean => performance.now() - since.current < GUARD_MS;
  return (
    <Drawer.Root open={shown} onOpenChangeComplete={onComplete} onOpenChange={(o, e) => {
      if (e.reason === 'outside-press' && justOpened()) e.cancel();
      else if (!o) onClose();
    }}>
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal>
          {/* forceRender: 押した先の画面やシートの上に重ねて開いたときも、後ろを暗くする */}
          <Drawer.Backdrop className="veil" forceRender />
          {/* mousedown を止めないと、フォーカスがシートの外へ出る */}
          <Drawer.Viewport className="sheet-view" onMouseDown={e => { if (e.target === e.currentTarget && justOpened()) e.preventDefault(); }}>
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
