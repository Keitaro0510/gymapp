// 今日の画面（仮。計画の Task 6 で作る）
import { openOverlay } from '../../navigation.ts';
import { PrimaryButton, Screen } from '../../react/index.ts';

export function TodayScreen() {
  return (
    <Screen title="今日" sub="作っている途中です" scroll={false}>
      <div className="mt-auto"><PrimaryButton onClick={() => openOverlay({ kind: 'menu' })}>今日のメニュー</PrimaryButton></div>
    </Screen>
  );
}
