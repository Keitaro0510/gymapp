// 自己ベストの演出: 体の、その部位が光り、数字が大きく出る。2秒ほどで消える。
// 下のボタンはふさがない（見えたままで、押せばそのまま効く）。絵の上を押したら、消えるだけ
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { AvatarStill } from '../../avatar/avatar-still.tsx';
import type { NewRecord } from '../../coach/types.ts';
import type { Muscle, Parts } from '../../muscles.ts';
import { BigNumber, Icon } from '../../react/index.ts';
import { bodySide } from './log-core.ts';

const SHOW_MS = 2000;
/** 体の図の上から何%の所を、まん中に見せるか */
const HEIGHT: Record<Muscle, number> = {
  chest: 26, lats: 30, upper_back: 21, erector: 34, delt_front: 23, delt_side: 23, delt_rear: 23, biceps: 32, triceps: 32, forearm: 40, abs: 38, glutes: 52, quads: 62, hamstrings: 66, calves: 80,
};

export function RecordFlash({ record, parts, onDone }: { record: NewRecord; parts: Parts | undefined; onDone(): void }) {
  const { kind, ex, value, previous, text } = record;
  const [shown, setShown] = useState(previous);
  const [lit, setLit] = useState(false);
  const done = useRef(onDone), root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (): void => done.current();
    // 数字が伸び、光が走り抜けたあとも、部位は灯ったまま
    const timers = [setTimeout(() => setShown(value), 220), setTimeout(() => setLit(true), 650), setTimeout(close, SHOW_MS)];
    const onDown = (e: PointerEvent): void => { if (!root.current?.contains(e.target as Node)) close(); };
    document.addEventListener('pointerdown', onDown, true);
    return () => { timers.forEach(clearTimeout); document.removeEventListener('pointerdown', onDown, true); };
  }, [value]);
  const primary = parts?.primary;
  return (
    <div ref={root} className="log-record" role="status" onClick={onDone}>
      {primary && <div className="log-record-body" style={{ '--y': `${HEIGHT[primary]}%` } as CSSProperties}><AvatarStill levels={lit ? { [primary]: 1 } : {}} side={bodySide({ [primary]: 1 })} flash={{ muscles: [primary], key: 1 }} /></div>}
      <div className="log-record-text">
        <p><Icon name="trophy" size={22} />自己ベスト</p>
        <BigNumber value={shown} unit={kind === 'weight' ? 'kg' : '回'} decimals={Number.isInteger(value) ? 0 : value * 10 % 1 ? 2 : 1} className="log-record-number" />
        <p>{ex}</p>
        <p>{text}</p>
      </div>
    </div>
  );
}
