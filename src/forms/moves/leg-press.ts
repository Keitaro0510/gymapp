// レッグプレス（45度）: 背中とお尻をシートに付けたまま、すねが床と平行になるまで下ろし、膝が伸びきる手前まで押す
import { legPress } from '../machines.ts';

export const { at } = legPress({ from: 10, to: 90, width: 0.32, out: 12, high: 0.05 });
