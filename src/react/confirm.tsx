// 確かめの画面。ブラウザの confirm の代わり
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { createStore } from '../store.ts';
import { GhostButton, PrimaryButton } from './buttons.tsx';
import { useLast, useLayer } from './layers.tsx';
import { useStore } from './store.ts';

interface Question { title: string; body?: string; ok: string; danger?: boolean }
const askStore = createStore<(Question & { answer(ok: boolean): void }) | null>(null);

/** 「はい」なら true。「やめる」・「戻る」・外側を押したときは false。danger は、消すなど元にもどせない操作 */
export function confirmDialog(p: Question): Promise<boolean> {
  askStore.get()?.answer(false); // 前の確かめが残っていたら「やめる」にする
  return new Promise(resolve => {
    askStore.set({ ...p, answer(ok) { askStore.set(null); resolve(ok); } });
  });
}

/** 確かめの画面を出す場所（アプリの枠が1つだけ置く） */
export function ConfirmHost() {
  const ask = useStore(askStore);
  const cancel = (): void => ask?.answer(false);
  const { shown } = useLayer(ask !== null, cancel);
  const last = useLast(ask, shown);
  return (
    <AlertDialog.Root open={shown} onOpenChange={o => { if (!o) cancel(); }}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="ask-veil" onClick={cancel} />
        <AlertDialog.Viewport className="ask-view pointer-events-none">
          <AlertDialog.Popup className="card ask pointer-events-auto">
            <AlertDialog.Title className="text-17 font-semibold">{last?.title}</AlertDialog.Title>
            {last?.body && <AlertDialog.Description className="mt-2 text-14 whitespace-pre-line text-ice">{last.body}</AlertDialog.Description>}
            <div className="mt-5 flex flex-col gap-2">
              {last?.danger
                ? <GhostButton danger onClick={() => ask?.answer(true)}>{last.ok}</GhostButton>
                : <PrimaryButton onClick={() => ask?.answer(true)}>{last?.ok}</PrimaryButton>}
              <button type="button" className="h-12 text-16 text-ice" onClick={cancel}>やめる</button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
