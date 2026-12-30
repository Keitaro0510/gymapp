// 体から左右に引く線と、大きな数字（見本 A の今日の画面）。線の先は、体の動きについてくる。
// 毎回の描き直しで React を通さず、transform だけを書き換える
import { useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, JSX, Ref } from 'react';
import type { Muscle } from '../muscles.ts';
import type { Side } from './avatar.ts';
import { EDGE, arrange, fitFrame } from './callouts.ts';
import type { Hand, Seat } from './callouts.ts';
import { STILL } from './still/data.ts';

export interface AvatarLabel { muscle: Muscle; title: string; value: string; unit?: string }
/** 部位の、線の先（px）。見えていなければ visible=false */
export type Tip = (muscle: Muscle, hand: Hand) => { x: number; y: number; visible: boolean };
export interface CalloutsHandle { follow(): void }

const RING = 5.5;
const INK = '#cfe6ff';
const fill: CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none' };
/** 細い線。回しても、ぎざぎざに見えないように、上下に透明の余白を付ける */
const line: CSSProperties = { position: 'absolute', left: 0, height: 1, padding: '2px 0', marginTop: -2.5, boxSizing: 'content-box', background: INK, backgroundClip: 'content-box', opacity: 0.85, transformOrigin: '0 50%', willChange: 'transform' };

/** 静止画での線の先 */
export function stillTip(side: Side, size: { width: number; height: number }): Tip {
  const frame = fitFrame(size.width, size.height);
  return (muscle, hand) => {
    const spot = STILL[side].muscles[muscle]?.[hand];
    return spot ? { x: frame.x + (spot[0] ?? 0) * frame.scale, y: frame.y + (spot[1] ?? 0) * frame.scale, visible: true } : { x: 0, y: 0, visible: false };
  };
}

interface CalloutsProps {
  labels: readonly AvatarLabel[];
  side: Side;
  /** 置く場所の大きさ（px） */
  size: { width: number; height: number };
  shown: boolean;
  /** いまの、線の先 */
  tip: Tip;
  /** 体が動いたら follow() を呼ぶ */
  ref: Ref<CalloutsHandle>;
}

export function Callouts(p: CalloutsProps): JSX.Element | null {
  const { side, size } = p;
  // この向きから見える部位だけ。多くても3つ
  const list = p.labels.filter(l => STILL[side].muscles[l.muscle]).slice(0, 3);
  const root = useRef<HTMLDivElement>(null), seats = useRef<(Seat | null)[]>([]);
  const [, redraw] = useState(0);
  const number = Math.round(Math.min(46, Math.max(34, size.height * 0.066))), textHeight = number + 22;
  const signature = JSON.stringify([side, size, list]);

  const parts = (i: number) => root.current?.querySelectorAll<HTMLElement>(`[data-row="${i}"]`);
  const follow = () => {
    list.forEach((l, i) => {
      const seat = seats.current[i], [beam, ring] = parts(i) ?? [];
      if (!seat || !beam || !ring) return;
      const to = p.tip(l.muscle, seat.hand), dx = to.x - seat.bend, dy = to.y - seat.y, d = Math.hypot(dx, dy);
      const show = to.visible && d > RING ? '' : 'hidden';
      beam.style.visibility = ring.style.visibility = show;
      beam.style.transform = `translate(${seat.bend}px,${seat.y}px) rotate(${Math.atan2(dy, dx)}rad) scaleX(${Math.max(0, d - RING) / 100})`;
      ring.style.transform = `translate(${to.x}px,${to.y}px)`;
    });
  };
  useImperativeHandle(p.ref, () => ({ follow }));

  // 字の幅を測ってから、席を決める（描く前に終わる）
  useLayoutEffect(() => {
    const tip = stillTip(side, size), texts = [...(root.current?.querySelectorAll<HTMLElement>('[data-text]') ?? [])];
    seats.current = arrange(list.map((l, i) => ({ left: tip(l.muscle, 'left'), right: tip(l.muscle, 'right'), width: Math.max(48, texts[i]?.offsetWidth ?? 0) })), size, textHeight);
    redraw(n => n + 1);
  }, [signature]);
  useLayoutEffect(follow);

  if (!size.width || !list.length) return null;
  return (
    <div ref={root} aria-hidden="true" style={{ ...fill, opacity: p.shown ? 1 : 0, transition: 'opacity .2s' }}>
      {list.map((l, i) => {
        const seat = seats.current[i], hand = seat?.hand ?? 'left', y = seat?.y ?? 0, hidden: CSSProperties = seat ? {} : { visibility: 'hidden' };
        return (
          <div key={l.muscle} style={{ ...fill, ...hidden }}>
            <div data-text style={{ position: 'absolute', [hand]: EDGE, top: y - textHeight, textAlign: hand, whiteSpace: 'nowrap', textShadow: '0 0 12px rgba(4,18,46,.6)' }}>
              <span style={{ display: 'block', font: '14px/18px var(--font-sans, sans-serif)', color: '#d5e8ff' }}>{l.title}</span>
              <b style={{ display: 'block', font: `200 ${number}px/${number}px var(--font-num, system-ui)`, letterSpacing: '-.03em', fontVariantNumeric: 'tabular-nums' }}>
                {l.value}{l.unit && <em style={{ font: '300 18px/1 var(--font-num, system-ui)', letterSpacing: 0, marginLeft: 2 }}>{l.unit}</em>}
              </b>
            </div>
            <i style={{ ...line, top: y, left: hand === 'left' ? EDGE : seat?.bend, width: Math.abs((seat?.bend ?? 0) - (hand === 'left' ? EDGE : size.width - EDGE)) }} />
            <i data-row={i} style={{ ...line, top: 0, width: 100 }} />
            <i data-row={i} style={{ position: 'absolute', left: -RING, top: -RING, width: RING * 2, height: RING * 2, boxSizing: 'border-box', border: '1.2px solid #fff', borderRadius: '50%', background: 'radial-gradient(#fff 1.6px, transparent 2.1px)', willChange: 'transform' }} />
          </div>
        );
      })}
    </div>
  );
}
