// ボタン・切り替え・札・入切
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Switch } from '@base-ui/react/switch';
import { Icon, type IconName } from './icons.tsx';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  /** 左に付ける絵 */
  icon?: IconName;
  /** 小さい形（高さ 44px。幅は字に合わせる） */
  small?: boolean;
}

/** だいだいの主ボタン。いま押してほしいもの。1つの画面に1つだけ */
export function PrimaryButton({ children, icon, small, className = '', ...rest }: ButtonProps) {
  return <button type="button" {...rest} className={`btn btn-go ${small ? 'btn-small' : ''} ${className}`}>{icon && <Icon name={icon} size={22} />}{children}</button>;
}

/** ふちだけのボタン。danger は、消すなど気をつける操作（字の色だけ変える） */
export function GhostButton({ children, icon, small, danger, className = '', ...rest }: ButtonProps & { danger?: boolean }) {
  return <button type="button" {...rest} className={`btn btn-ghost ${danger ? 'danger' : ''} ${small ? 'btn-small' : ''} ${className}`}>{icon && <Icon name={icon} size={22} />}{children}</button>;
}

/** 絵だけのボタン（44px）。label は読み上げの名前 */
export function IconButton({ name, label, className = '', size = 24, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { name: IconName; label: string; size?: number }) {
  return <button type="button" {...rest} aria-label={label} className={`icon-btn ${className}`}><Icon name={name} size={size} /></button>;
}

/** 2〜4つから1つを選ぶ切り替え。白い板がすべる。wide で幅いっぱい */
export function Seg<T extends string>({ value, options, onChange, label, wide, className = '' }: {
  value: T; options: readonly { value: NoInfer<T>; label: string }[]; onChange(v: NoInfer<T>): void; label: string; wide?: boolean; className?: string;
}) {
  const at = options.findIndex(o => o.value === value);
  return (
    <div className={`seg ${wide ? 'wide' : ''} ${className}`} role="radiogroup" aria-label={label}>
      {at >= 0 && <i className="plate" style={{ width: `calc((100% - 4px) / ${options.length})`, transform: `translateX(${at * 100}%)` }} />}
      {options.map(o => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => { if (o.value !== value) onChange(o.value); }}>{o.label}</button>
      ))}
    </div>
  );
}

/** 札。選んでいると白くなる（部位・時間・種目など） */
export function Chip({ selected, children, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean }) {
  return <button type="button" {...rest} aria-pressed={selected ?? false} className={`chip ${className}`}>{children}</button>;
}

/** 入・切 */
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange(v: boolean): void; label: string; disabled?: boolean }) {
  return <Switch.Root className="toggle" checked={checked} onCheckedChange={v => onChange(v)} aria-label={label} disabled={disabled}><Switch.Thumb /></Switch.Root>;
}
