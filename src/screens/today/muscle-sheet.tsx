// 体の部位を押したときのシート（仮。計画の Task 6 で作る）
import { MUSCLE_LABEL, type Muscle } from '../../muscles.ts';
import { Sheet } from '../../react/index.ts';

export function MuscleSheet({ muscle, onClose }: { muscle: Muscle; onClose(): void }) {
  return <Sheet open onClose={onClose} title={MUSCLE_LABEL[muscle]}><p className="pb-4 text-14 text-ice">作っている途中です</p></Sheet>;
}
