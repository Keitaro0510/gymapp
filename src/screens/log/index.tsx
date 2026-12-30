// 記録の画面（仮。計画の Task 7 で作る）
import { Empty, Screen } from '../../react/index.ts';

export function LogScreen() {
  return <Screen title="記録" scroll={false}><Empty title="作っている途中です" body="ここで、重さと回数を記録します" /></Screen>;
}
