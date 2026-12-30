// 種目の管理と、種目のページ（仮。計画の Task 10 で作る）
import { closeOverlay, openOverlay } from '../../navigation.ts';
import { Empty, Row, SubPage, useAppState } from '../../react/index.ts';

export function ExercisesPage() {
  const { exerciseInfos } = useAppState();
  return (
    <SubPage title="種目の管理" onClose={closeOverlay}>
      {exerciseInfos.map(e => <Row key={e.id} title={e.name} onClick={() => openOverlay({ kind: 'exercise', id: e.id })} />)}
    </SubPage>
  );
}

export function ExercisePage({ id }: { id: string }) {
  const { exerciseInfos } = useAppState();
  const info = exerciseInfos.find(e => e.id === id);
  return <SubPage title={info?.name ?? '種目'} onClose={closeOverlay}><Empty title="作っている途中です" body="ここで、部位とやり方のメモを変えます" /></SubPage>;
}
