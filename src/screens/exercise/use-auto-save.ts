// 書いたら、そのまま保存する欄。欄を離れたとき・アプリが裏に回ったとき・画面を閉じたときに保存する（保存のボタンを押し忘れても、なくさない）
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { toast } from '../../react/index.ts';

export interface AutoSave {
  value: string;
  /** 保存できなかった理由。書いた字は残っている */
  error: string | null;
  /** 開いてから1回でも保存した（書き直すと、もどる） */
  done: boolean;
  onChange(text: string): void;
  onBlur(): void;
}

/** saved は、いま保存してある字。save は、できたら null、できなければ、その理由を返す */
export function useAutoSave(saved: string, save: (text: string) => string | null): AutoSave {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const typed = useRef<string | null>(null); // 保存していない字。画面の描き直しを待たずに読む
  const latest = useRef(save);
  useLayoutEffect(() => { latest.current = save; });

  const flush = useCallback((): string | null => {
    if (typed.current === null) return null;
    const reason = latest.current(typed.current);
    setError(reason);
    if (reason === null) { typed.current = null; setDraft(null); setDone(true); }
    return reason;
  }, []);

  useEffect(() => {
    const onHide = (): void => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      const text = typed.current;
      const reason = flush();
      if (reason !== null) toast(`${reason}（保存していません）`);
      else if (text !== null) toast('保存しました');
    };
  }, [flush]);

  return {
    value: draft ?? saved, error, done,
    onChange(text) {
      typed.current = text === saved ? null : text; // 元の字に戻したら、保存しない
      setDraft(typed.current);
      setError(null);
      setDone(false);
    },
    onBlur: flush,
  };
}
