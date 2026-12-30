// 部位と時間を選んで、メニューを作るシート（仮。計画の Task 6 で作る）
import type { MenuTarget } from '../../coach/types.ts';
import { goTab } from '../../navigation.ts';
import { PrimaryButton, Sheet } from '../../react/index.ts';

export function MenuSheet({ part, onClose }: { part?: MenuTarget; onClose(): void }) {
  return (
    <Sheet open onClose={onClose} title="今日のメニュー" footer={<PrimaryButton onClick={() => goTab('log')}>このメニューで始める</PrimaryButton>}>
      <p className="pb-4 text-14 text-ice">作っている途中です（{part ?? 'auto'}）</p>
    </Sheet>
  );
}
