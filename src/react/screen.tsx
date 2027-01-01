// 画面の枠: タブの画面（Screen）と、押した先の全画面（SubPage）
import { useEffect, useRef, type ReactNode } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { openOverlay, topStore } from '../navigation.ts';
import { IconButton } from './buttons.tsx';
import { mayClose, useLast, useLayer } from './layers.tsx';
import { NoticeMark } from './notice.tsx';
import { useStore } from './store.ts';

const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * タブの1画面。題と補足、右上に歯車（設定）が付く。
 * scroll を false にすると、中身は縦に並ぶ箱（flex）になり、画面の高さにおさまる（今日・記録）
 */
export function Screen({ title, sub, right, children, scroll = true, className = '' }: {
  title?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; scroll?: boolean; className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const top = useStore(topStore);
  useEffect(() => { ref.current?.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' }); }, [top]);
  return (
    <section ref={ref} className={`screen ${scroll ? 'scroll' : ''} ${className}`}>
      <header className="screen-head">
        <div className="min-w-0">
          {title != null && <h1>{title}</h1>}
          {sub != null && <p className="sub">{sub}</p>}
        </div>
        <div className="screen-side">{right}<NoticeMark /><SettingsButton /></div>
      </header>
      {children}
    </section>
  );
}

/** 歯車。Screen が右上に置く */
export function SettingsButton() {
  return <IconButton name="gear" label="設定" size={25} onClick={() => openOverlay({ kind: 'settings' })} />;
}

/**
 * 押した先の全画面。右から入り、左上のもどるボタンか「戻る」（端からの動作）で閉じる。
 * openOverlay で開く画面では、onClose に closeOverlay を渡す。画面の中だけで開くときは、いつも置いておいて open で開け閉めする。
 * bare は、題の帯を出さずに全面を使う（ふり返り・フォーム）。もどるボタンだけ左上に浮く。title は読み上げに使う
 */
export function SubPage({ title, onClose, right, children, open = true, bare = false, className = '' }: {
  title: string; onClose(): void; right?: ReactNode; children: ReactNode; open?: boolean; bare?: boolean; className?: string;
}) {
  const { shown, onComplete } = useLayer(open, onClose);
  const last = useLast({ title, right, children }, shown);
  const popup = useRef<HTMLDivElement>(null); // 最初の焦点は、画面そのものに置く。「もどる」に置くと、iPhone で丸い枠が付いて見える
  return (
    // 外側を押しても閉じない（全画面なので、押すのは上に出た知らせだけ）
    <Dialog.Root open={shown} onOpenChange={o => { if (!o && shown) onClose(); }} onOpenChangeComplete={onComplete} disablePointerDismissal>
      <Dialog.Portal>
        <Dialog.Popup ref={popup} initialFocus={popup} className={`page ${bare ? 'bare' : ''} ${className}`}>
          <header className="page-head">
            {/* 速く2回押しても、下の画面まで閉じない。shown は、右へ出ていく途中なら false */}
            <IconButton name="back" label="もどる" size={26} onClick={() => { if (shown && mayClose()) onClose(); }} />
            <Dialog.Title render={<h1 className={bare ? 'sr-only' : ''} />}>{last.title}</Dialog.Title>
            <div className="flex justify-end">{last.right}</div>
          </header>
          <div className="page-body">{last.children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
