// ± の数字・数字の入力・数えながら変わる数字
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import NumberFlow from '@number-flow/react';
import { PrimaryButton } from './buttons.tsx';
import { formatNumber, nextDelay, stepValue } from './dial-core.ts';
import { Icon } from './icons.tsx';
import { padPress, padStart, padText, padValue, type PadKey } from './number-pad-core.ts';
import { Sheet } from './sheet.tsx';

const EASE = 'cubic-bezier(.2,.8,.2,1)';
const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 押した瞬間に1回、押し続けるとくり返す。キーボード・読み上げの「押す」でも1回動く */
function useRepeat(fire: () => void): { onPointerDown(e: PointerEvent): void; onPointerUp(): void; onPointerCancel(): void; onClick(e: { detail: number }): void; onContextMenu(e: { preventDefault(): void }): void } {
  const latest = useRef(fire);
  useLayoutEffect(() => { latest.current = fire; });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = (): void => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  useEffect(() => {
    // 押したまま、ほかのアプリに移ったとき・部品が消えたとき
    const onHide = (): void => stop();
    window.addEventListener('blur', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => { stop(); window.removeEventListener('blur', onHide); document.removeEventListener('visibilitychange', onHide); };
  }, []);
  return {
    onPointerDown(e) {
      if (e.button !== 0) return;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* もう離している */ }
      stop();
      latest.current();
      let delay = nextDelay(null);
      const loop = (): void => {
        latest.current();
        delay = nextDelay(delay);
        timer.current = setTimeout(loop, delay);
      };
      timer.current = setTimeout(loop, delay);
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onClick(e) { if (e.detail === 0) latest.current(); },
    onContextMenu(e) { e.preventDefault(); },
  };
}

/** ± のボタン。端まで来たら薄くなる（disabled にはしない。押している途中で消えると、離したことが伝わらない） */
function StepButton({ dir, label, atEnd, onStep }: { dir: 1 | -1; label: string; atEnd: boolean; onStep(dir: 1 | -1): void }) {
  const repeat = useRepeat(() => onStep(dir));
  return (
    <button type="button" className="pm" aria-label={label} aria-disabled={atEnd || undefined} {...repeat}>
      <Icon name={dir > 0 ? 'plus' : 'minus'} size={28} />
    </button>
  );
}

/**
 * 大きな数字と左右の ±。押し続けると、だんだん速く進む。
 * onTapNumber を渡すと、数字を押せる（NumberPad を開くのに使う）。zeroText は 0 のときに出す字（自重など）
 */
export function Dial({ value, unit, step, min, max, onChange, onTapNumber, label, zeroText }: {
  value: number; unit: string; step: number; min: number; max: number; onChange(v: number): void; onTapNumber?(): void; label: string; zeroText?: string;
}) {
  // 押し続けている間は、画面の描き直しを待たずに、手元の値を進める（取りこぼさない）
  const now = useRef(value);
  const shown = useRef(value);
  const number = useRef<HTMLElement>(null);
  const lastStep = useRef(0);
  useLayoutEffect(() => {
    now.current = value;
    const dir = Math.sign(value - shown.current);
    shown.current = value;
    const t = performance.now();
    const fast = t - lastStep.current < 110; // 速く進んでいる間は、動きを付けない（数字が読めなくなる）
    lastStep.current = t;
    if (!dir || fast || reducedMotion()) return;
    number.current?.animate([{ transform: `translateY(${-dir * 14}px)`, opacity: .35 }, { transform: 'none', opacity: 1 }], { duration: 170, easing: EASE });
  }, [value]);
  const move = (dir: 1 | -1): void => {
    const next = stepValue(now.current, dir, { step, min, max });
    if (next === now.current) return;
    now.current = next;
    onChange(next);
  };
  const words = value === 0 && zeroText !== undefined;
  const text = words ? zeroText : formatNumber(value);
  const face = <>
    <b ref={number} className={`num ${words ? 'words' : text.length > 4 ? 'long' : ''}`}>{text}</b>
    <small>{words ? ' ' : unit}</small>
  </>;
  return (
    <div className="dial" role="group" aria-label={label}>
      <StepButton dir={-1} label={`${label}を ${formatNumber(step)}${unit} 減らす`} atEnd={value <= min} onStep={move} />
      {onTapNumber
        ? <button type="button" className="dial-num" onClick={onTapNumber} aria-label={`${label} ${text}${words ? '' : unit}。押すと数字を入力`}>{face}</button>
        : <div className="dial-num" aria-live="polite">{face}</div>}
      <StepButton dir={1} label={`${label}を ${formatNumber(step)}${unit} 増やす`} atEnd={value >= max} onStep={move} />
    </div>
  );
}

const PAD_KEYS: readonly PadKey[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'];

/** 数字の入力（シート）。最初の数字で、今の値と置き換わる。「決定」で onDone を呼ぶ（閉じるのは、呼んだ側で open を false に） */
export function NumberPad({ open, title, value, decimals, onDone, onClose, unit }: {
  open: boolean; title: string; value: number; decimals: boolean; onDone(v: number): void; onClose(): void; unit?: string;
}) {
  const [pad, setPad] = useState(() => padStart(value));
  const [was, setWas] = useState(open);
  if (was !== open) { setWas(open); if (open) setPad(padStart(value)); } // 開くたびに、今の値から始める
  const press = (key: PadKey): void => setPad(s => padPress(s, key, decimals));
  const done = (): void => onDone(padValue(pad));
  const onKeyDown = (e: KeyboardEvent): void => {
    if (/^[0-9]$/.test(e.key)) press(e.key as PadKey);
    else if (e.key === '.' || e.key === ',') press('.');
    else if (e.key === 'Backspace') press('back');
    else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) done();
  };
  return (
    <Sheet open={open} onClose={onClose} title={title} footer={<PrimaryButton onClick={done}>決定</PrimaryButton>}>
      <div onKeyDown={onKeyDown}>
        <p className={`num pb-4 text-center text-[64px] ${pad.fresh ? 'opacity-60' : ''}`} aria-live="polite">{padText(pad)}{unit && <small className="ml-1 text-19 text-ice">{unit}</small>}</p>
        <div className="pad" data-base-ui-swipe-ignore="">
          {PAD_KEYS.map(key => key === '.' && !decimals ? <span key={key} /> : (
            <button
              key={key} type="button" aria-label={key === 'back' ? '1文字消す' : key === '.' ? '小数点' : undefined}
              onPointerDown={e => { if (e.button === 0) press(key); }} onClick={e => { if (e.detail === 0) press(key); }}
            >{key === 'back' ? <Icon name="backspace" size={26} /> : key}</button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

/** 数えながら変わる大きな数字。大きさは className で（例: text-[100px]）。decimals は小数のけた数 */
export function BigNumber({ value, unit, decimals = 0, className = '' }: { value: number; unit?: ReactNode; decimals?: number; className?: string }) {
  return (
    <span className={`num ${className}`}>
      <NumberFlow value={value} locales="ja-JP" format={{ minimumFractionDigits: decimals, maximumFractionDigits: decimals }} transformTiming={{ duration: 600, easing: EASE }} spinTiming={{ duration: 600, easing: EASE }} willChange />
      {unit != null && <small className="ml-[.12em] text-[max(14px,.24em)] font-light tracking-normal text-ice">{unit}</small>}
    </span>
  );
}
