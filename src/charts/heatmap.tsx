// 1年の濃淡。1日が1つの灯りで、多くやった日ほど大きく明るい。横に半年ずつ、2段に分けて、画面の幅におさめる（横に送らなくても1年が見える）。
// 同じ濃さの日は、まとめて1つのパスで描く（364日でも、要素は数個）
import { useMemo, useRef } from 'react';
import { dotsPath, type Pt } from './curve.ts';
import { sliderProps, useScrub, useSeen, useWidth } from './hooks.ts';
import './charts.css';

export interface HeatCell {
  /** 0（なし）〜levels */
  level: number;
  /** まだ来ていない日。描かず、選べない */
  future?: boolean;
}

const ROWS = 7;
/** 左の曜日の字・上の月の字・段と段の間 */
const LEFT = 22, HEAD = 22, GAP = 16;

export function Heatmap({ cells, levels, bands = 2, months, selected, onSelect, label, textAt }: {
  /** 週ごとに、月曜から日曜まで。古い順。最後の列が今週 */
  cells: readonly HeatCell[];
  levels: number;
  /** 何段に分けるか */
  bands?: number;
  /** 月が変わる列と、その字 */
  months: readonly { col: number; text: string }[];
  selected: number | null;
  onSelect(i: number | null): void;
  label: string;
  textAt(i: number): string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const width = useWidth(ref), seen = useSeen(ref);
  const cols = Math.ceil(cells.length / ROWS), perBand = Math.ceil(cols / bands);
  const pitch = width ? (width - LEFT) / perBand : 0, bandH = HEAD + ROWS * pitch + GAP;
  const height = Math.max(0, bands * bandH - GAP);
  const lastDay = cells.findLastIndex(c => !c.future);

  const at = (i: number): Pt => {
    const col = Math.floor(i / ROWS), band = Math.floor(col / perBand);
    return { x: LEFT + (col % perBand + .5) * pitch, y: band * bandH + HEAD + (i % ROWS + .5) * pitch };
  };
  const paths = useMemo(() => {
    const byLevel: Pt[][] = Array.from({ length: levels + 1 }, () => []);
    if (pitch) cells.forEach((c, i) => { if (!c.future) byLevel[Math.min(levels, Math.max(0, c.level))]?.push(at(i)); });
    return byLevel.map(dotsPath);
  }, [cells, levels, pitch, perBand]); // at は、ここに書いたものだけで決まる

  const scrub = useScrub(ref, {
    count: lastDay + 1, selected, rest: lastDay, onSelect, keyStep: { x: ROWS, y: -1 },
    indexAt(x, y) {
      if (!pitch) return -1;
      const band = Math.min(bands - 1, Math.max(0, Math.floor(y / bandH)));
      const col = Math.min(perBand - 1, Math.max(0, Math.floor((x - LEFT) / pitch)));
      const row = Math.min(ROWS - 1, Math.max(0, Math.floor((y - band * bandH - HEAD) / pitch)));
      return Math.min(lastDay, (band * perBand + col) * ROWS + row);
    },
  });
  const ring = selected !== null ? at(selected) : null, today = lastDay >= 0 ? at(lastDay) : null;

  return (
    <div
      ref={ref} className="ch-scrub ch-heat" data-live={selected !== null || undefined} data-seen={seen || undefined} style={{ height }}
      {...sliderProps(label, lastDay + 1, selected ?? lastDay, lastDay >= 0 ? textAt(selected ?? lastDay) : '')} {...scrub}
    >
      {pitch > 0 && <>
        <div className="ch-wipe"><div>
          <svg width={width} height={height} aria-hidden="true">
            {paths.map((d, i) => d && <path key={i} d={d} data-level={i} style={{ strokeWidth: i ? pitch * (.34 + .56 * i / levels) : 2.4 }} />)}
          </svg>
        </div></div>
        <div className="ch-heat-text" aria-hidden="true">
          {Array.from({ length: bands }, (_, b) => ['月', '水', '金', '日'].map((d, k) => (
            <span key={`${b}${d}`} style={{ left: 0, top: b * bandH + HEAD + (k * 2 + .5) * pitch }}>{d}</span>
          )))}
          {months.map(m => {
            const band = Math.floor(m.col / perBand), left = LEFT + (m.col % perBand) * pitch;
            return left < width - 26 && <span key={m.col} style={{ left, top: band * bandH + HEAD / 2 - 2 }}>{m.text}</span>;
          })}
        </div>
        {today && <i className="ch-heat-today" style={{ width: pitch, height: pitch, transform: `translate(${today.x - pitch / 2}px, ${today.y - pitch / 2}px)` }} />}
        {ring && <i className="ch-heat-ring" style={{ transform: `translate(${ring.x}px, ${ring.y}px)` }} />}
      </>}
    </div>
  );
}
