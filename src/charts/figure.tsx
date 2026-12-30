// 主役の大きな数字。なぞっている間は、指に遅れないように速く、そのほかはゆっくり変わる
import type { ReactNode } from 'react';
import NumberFlow from '@number-flow/react';

const EASE = 'cubic-bezier(.2,.8,.2,1)';

export function Figure({ value, unit, decimals = 0, maxDecimals = decimals, quick = false, className = '' }: {
  value: number;
  unit?: ReactNode;
  /** 小数のけた（いつも出す分）と、出してよい分 */
  decimals?: number;
  maxDecimals?: number;
  /** なぞっている間 */
  quick?: boolean;
  /** 大きさ（例: text-[100px]） */
  className?: string;
}) {
  const timing = { duration: quick ? 220 : 650, easing: EASE };
  return (
    <span className={`num ch-figure ${className}`}>
      <NumberFlow value={Number.isFinite(value) ? value : 0} locales="ja-JP" format={{ minimumFractionDigits: decimals, maximumFractionDigits: maxDecimals }} transformTiming={timing} spinTiming={timing} opacityTiming={{ duration: quick ? 120 : 300, easing: 'ease-out' }} willChange />
      {unit != null && <small>{unit}</small>}
    </span>
  );
}
