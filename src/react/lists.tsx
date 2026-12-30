// まとまり・一覧の行・何もないとき・入力の欄
import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { GhostButton } from './buttons.tsx';
import { Icon } from './icons.tsx';

/** 見出しの付いたまとまり。note は見出しの下の説明、right は見出しの右（切り替えなど） */
export function Section({ title, note, right, children, className = '' }: { title: string; note?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`mt-9 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-17 font-semibold">{title}</h2>
        {right}
      </div>
      {note && <p className="text-13 text-mist">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** 一覧の1行。onClick があれば押せて、右に山かっこが出る。value は右の値（Toggle などの部品も置ける） */
export function Row({ title, sub, value, onClick, danger }: { title: ReactNode; sub?: ReactNode; value?: ReactNode; onClick?(): void; danger?: boolean }) {
  const inner = <>
    <span className="min-w-0 flex-1">
      <span className={`row-title block ${danger ? 'text-warn' : ''}`}>{title}</span>
      {sub != null && <span className="row-sub block">{sub}</span>}
    </span>
    {value != null && <span className="row-value">{value}</span>}
  </>;
  return onClick
    ? <button type="button" className="row" onClick={onClick}>{inner}<span className="-mr-1 text-ice opacity-70"><Icon name="next" size={20} /></span></button>
    : <div className="row">{inner}</div>;
}

/** 何もないときの案内。次にすることを action で示す */
export function Empty({ title, body, action }: { title: string; body: string; action?: { label: string; onClick(): void } }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
      <p className="text-19 font-semibold">{title}</p>
      <p className="text-14 text-ice">{body}</p>
      {action && <GhostButton small className="mt-4" onClick={action.onClick}>{action.label}</GhostButton>}
    </div>
  );
}

interface FieldFrame { label: string; note?: ReactNode; error?: string | null }

function Labelled({ id, label, note, error, children }: FieldFrame & { id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-14 text-ice">{label}</label>
      {children}
      {note != null && !error && <p id={id + '-note'} className="mt-1.5 text-13 text-mist">{note}</p>}
      {error && <p id={id + '-note'} role="alert" className="mt-1.5 text-14 text-warn">{error}</p>}
    </div>
  );
}
const described = (id: string, { note, error }: FieldFrame): string | undefined => (note != null || error ? id + '-note' : undefined);

/** 1行の字の欄。error を渡すと、下に赤く出る */
export function TextField({ label, note, error, onChange, ...rest }: FieldFrame & { value: string; onChange(v: string): void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'>) {
  const id = useId();
  return (
    <Labelled {...{ id, label, note, error }}>
      <input type="text" autoComplete="off" {...rest} id={id} className="field" aria-invalid={error ? true : undefined} aria-describedby={described(id, { label, note, error })} onChange={e => onChange(e.target.value)} />
    </Labelled>
  );
}

/** 何行も書ける字の欄 */
export function TextArea({ label, note, error, onChange, ...rest }: FieldFrame & { value: string; onChange(v: string): void } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value'>) {
  const id = useId();
  return (
    <Labelled {...{ id, label, note, error }}>
      <textarea rows={3} {...rest} id={id} className="field" aria-invalid={error ? true : undefined} aria-describedby={described(id, { label, note, error })} onChange={e => onChange(e.target.value)} />
    </Labelled>
  );
}

/** 一覧から1つ選ぶ欄（iPhone の選ぶ画面が出る） */
export function SelectField({ label, note, error, onChange, options, ...rest }: FieldFrame & { value: string; onChange(v: string): void; options: readonly { value: string; label: string }[] } & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'value'>) {
  const id = useId();
  return (
    <Labelled {...{ id, label, note, error }}>
      <select {...rest} id={id} className="field" aria-invalid={error ? true : undefined} aria-describedby={described(id, { label, note, error })} onChange={e => onChange(e.target.value)}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Labelled>
  );
}
