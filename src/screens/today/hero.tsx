// 今日の画面の1画面目: 体・引き出し線・範囲と向きの切り替え・コーチのひとこと・主ボタン
import { Fragment, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { Side } from '../../avatar/avatar.ts';
import { AvatarView, type Flash } from '../../avatar/avatar-view.tsx';
import type { Levels } from '../../coach/types.ts';
import { openOverlay, overlayStore } from '../../navigation.ts';
import { ErrorBoundary, Icon, Seg, useStore } from '../../react/index.ts';
import { chooseRange, chooseSide } from './choice.ts';
import { phrases, type BodyRange, type Label } from './view.ts';

const RANGES = [{ value: 'day', label: '今日' }, { value: 'week', label: '今週' }, { value: 'recovery', label: '回復' }] as const;
const SIDES = [{ value: 'front', label: '前' }, { value: 'back', label: '後' }] as const;

export interface BodyLook { range: BodyRange; side: Side; levels: Levels; labels: readonly Label[] }

/** 腰のまわりの光の輪（見本 A）。体のうしろに置く */
function Rings({ pulse }: { pulse: string }) {
  return (
    <svg className="today-rings" aria-hidden="true">
      {[.36, .5, .66, .84].map((r, i) => <ellipse key={r} cx="50%" cy="52%" rx={`${r * 100}%`} ry={`${r * 12}%`} opacity={.3 - i * .065} />)}
      {pulse && <ellipse key={pulse} className="pulse" cx="50%" cy="52%" rx="50%" ry="6%" />}
    </svg>
  );
}

export function Hero({ look, flash, eyebrow, headline, children }: { look: BodyLook; flash: Flash | null; eyebrow: string; headline: string; children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null), foot = useRef<HTMLDivElement>(null);
  const above = useStore(overlayStore), picked = above.findLast(o => o.kind === 'muscle')?.muscle ?? null;

  useLayoutEffect(() => {
    const el = foot.current, box = stage.current, scroller = box?.parentElement;
    if (!el || !box || !scroller) return;
    // 体の大きさは、下の文字の高さに合わせる（文が2行になっても、数字が重ならないように）
    const measure = () => box.style.setProperty('--foot', `${el.offsetHeight}px`);
    measure();
    const sized = new ResizeObserver(measure);
    sized.observe(el);
    // 下へ流すと、体は深い所へ沈んでいく（上に来た文字と、数字が重ならないように）
    const sink = () => { box.style.opacity = String(Math.max(0, 1 - scroller.scrollTop / (box.clientHeight * .4))); };
    scroller.addEventListener('scroll', sink, { passive: true });
    return () => { sized.disconnect(); scroller.removeEventListener('scroll', sink); };
  }, []);

  const lit = Object.keys(look.levels).length > 0;
  return <>
    <div className="today-stage" ref={stage}>
      <Rings pulse={lit ? look.range : ''} />
      <ErrorBoundary frame={() => null}>
        <AvatarView
          className="today-body" levels={look.levels} palette={look.range === 'recovery' ? 'recovery' : 'load'} side={look.side} labels={look.labels} selected={picked} flash={flash}
          covered={above.some(o => o.kind === 'form')}
          onSide={chooseSide} onPick={m => { if (m) openOverlay({ kind: 'muscle', muscle: m }); }}
        />
      </ErrorBoundary>
    </div>
    <div className="today-fold">
      <div className="today-foot" ref={foot}>
        <div className="flex items-center justify-between">
          <Seg label="体に出すもの" value={look.range} options={RANGES} onChange={chooseRange} />
          <Seg label="体の向き" value={look.side} options={SIDES} onChange={chooseSide} />
        </div>
        <p className="mt-4 text-14 text-ice short:mt-3">{eyebrow}</p>
        <p className="today-word mt-0.5">{phrases(headline).map((p, i) => <Fragment key={i}>{i > 0 && <wbr />}{p}</Fragment>)}</p>
        <div className="mt-4 short:mt-3">{children}</div>
        <span className="today-next" aria-hidden="true"><Icon name="down" size={18} /></span>
      </div>
    </div>
  </>;
}
