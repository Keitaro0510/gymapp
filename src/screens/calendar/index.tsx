// カレンダーの画面（仮。計画の Task 8 で作る）
import { Row, Screen, useAppState } from '../../react/index.ts';

export function CalendarScreen() {
  const { workouts } = useAppState();
  return (
    <Screen title="カレンダー" sub={`記録 ${workouts.length}回`}>
      <div className="mt-4">{workouts.map(w => <Row key={w.id} title={new Date(w.date).toLocaleDateString('ja-JP')} sub={`${w.sets.length}セット`} />)}</div>
    </Screen>
  );
}
