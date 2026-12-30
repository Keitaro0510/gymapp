// 設定の画面（仮。計画の Task 10 で作る）
import { closeOverlay, openOverlay } from '../../navigation.ts';
import { Row, SubPage, useAppState } from '../../react/index.ts';

export function SettingsPage() {
  const { exerciseInfos } = useAppState();
  return (
    <SubPage title="設定" onClose={closeOverlay}>
      <Row title="種目の管理" value={`${exerciseInfos.length}種目`} onClick={() => openOverlay({ kind: 'exercises' })} />
      <Row title="前の版を開く" sub="作り直す前の画面です。記録は同じものを使います" onClick={() => { location.href = './old/'; }} />
    </SubPage>
  );
}
