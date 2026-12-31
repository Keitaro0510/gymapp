// 横の帯: 1本を割合で分ける帯（ShareBar）と、目安の幅に届いたかを見る横の棒（Meter）
import { useRef, type CSSProperties } from 'react';
import { useSeen } from './hooks.ts';
import './charts.css';

/** 1本を、割合で分ける。色は並びの順に決まり、割合が変わっても替わらない。数字は、置いた側で下に添える */
export function ShareBar({ parts, label }: { parts: readonly { id: string; share: number }[]; label: string }) {
  let start = 0;
  return (
    <div className="ch-share" role="img" aria-label={label}>
      {parts.map((p, i) => {
        const from = start;
        start += p.share;
        // となりの板に重ねて置き、左の端だけを動かす（幅は変えない）
        return <i key={p.id} data-part={i + 1} data-off={p.share <= 0 || undefined} style={{ transform: `translateX(${from * 100}%)`, zIndex: i } as CSSProperties} />;
      })}
    </div>
  );
}

/** 横の棒。part は 0〜1。level で明るさが変わる（1 暗い 〜 4 明るい） */
export function Meter({ part, level = 3, delay = 0 }: { part: number; level?: 1 | 2 | 3 | 4; delay?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useSeen(ref);
  const v = Number.isFinite(part) ? Math.min(1, Math.max(0, part)) : 0;
  return <span ref={ref} className="ch-meter" data-level={level} aria-hidden="true"><i style={{ transform: `translateX(${((seen ? v : 0) - 1) * 100}%)`, transitionDelay: `${delay}ms` }} /></span>;
}
