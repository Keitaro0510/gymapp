// 体のデータ（body.glb・form-body.glb）の中の、部位の番号の並び。tools/avatar/parts.py の REGIONS と同じ。最後の脊柱起立筋だけは、データに番号がなく、場所から計算する（spine.ts）
// 画面に並べる順は src/muscles.ts の MUSCLES。番号がずれると別の部位が光るので、部位を増やすときは、かならず最後に足す
import type { Muscle } from '../muscles.ts';

export const REGIONS: readonly Muscle[] = ['chest', 'delt_front', 'delt_side', 'delt_rear', 'lats', 'upper_back', 'biceps', 'triceps', 'forearm', 'abs', 'glutes', 'quads', 'hamstrings', 'calves', 'erector'];
