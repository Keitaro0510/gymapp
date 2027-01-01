// レッグエクステンション: 膝をマシンの軸に合わせて座り、すねの前のパッドを、膝がほぼ伸びる所まで上げる。動くのは膝だけ
import { legExtension } from '../machines.ts';

export const { at } = legExtension({ from: 95, to: -1 });
