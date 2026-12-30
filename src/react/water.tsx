// 青い水。上のふちが、ゆっくり波打つ
import type { CSSProperties, Ref } from 'react';

const WAVE = 'M0 9Q50 -5 100 9T200 9T300 9T400 9T500 9T600 9T700 9T800 9V18H0Z';

/**
 * 親（position: relative; overflow: hidden）の中を、level（0〜1）の高さまで水で満たす。
 * なめらかに動かすときは、ref で受けた要素の style の --level を、requestAnimationFrame で変える（描き直しが起きない）
 */
export function Water({ level, ref, className = '' }: { level: number; ref?: Ref<HTMLDivElement>; className?: string }) {
  return (
    <div ref={ref} className={`water ${className}`} style={{ '--level': level } as CSSProperties} aria-hidden="true">
      <svg className="back" viewBox="0 0 800 18" preserveAspectRatio="none"><path fill="#7fbaff" d={WAVE} /></svg>
      <svg viewBox="0 0 800 18" preserveAspectRatio="none"><path fill="#2670e8" fillOpacity=".72" d={WAVE} /></svg>
      <div className="water-body" />
    </div>
  );
}
