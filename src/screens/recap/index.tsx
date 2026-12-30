// 月・年のふり返り（仮。計画の Task 9 で作る）
import { closeOverlay } from '../../navigation.ts';
import { Empty, SubPage } from '../../react/index.ts';

export function RecapPage({ period, start }: { period: 'month' | 'year'; start: string }) {
  return <SubPage title={period === 'month' ? '月のふり返り' : '年のふり返り'} onClose={closeOverlay}><Empty title="作っている途中です" body={start} /></SubPage>;
}
