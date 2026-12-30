// 種目の部位（主1つ・補助いくつか）を選ぶときの決まりと、体の光り方。DOM にも通信にも触れない
import type { Levels } from '../../coach/types.ts';
import type { Muscle, Parts } from '../../muscles.ts';

/** 主の部位を選ぶ。同じ部位は補助から外す。もう選んである部位なら外す（未設定にもどる） */
export function withPrimary(parts: Parts, muscle: Muscle): Parts {
  if (parts.primary === muscle) return { ...parts, primary: null };
  return { primary: muscle, secondary: parts.secondary.filter(m => m !== muscle) };
}

/** 補助の部位を足す・外す。主と同じ部位は選べない */
export function toggleSecondary(parts: Parts, muscle: Muscle): Parts {
  if (parts.primary === muscle) return parts;
  const { secondary } = parts;
  return { ...parts, secondary: secondary.includes(muscle) ? secondary.filter(m => m !== muscle) : [...secondary, muscle] };
}

/** 体の光り方。主は1、補助は0.5（負荷の数え方と同じ割合） */
export function partLevels({ primary, secondary }: Parts): Levels {
  return Object.fromEntries([...secondary.map(m => [m, .5] as const), ...(primary ? [[primary, 1] as const] : [])]);
}

const BACK: readonly Muscle[] = ['delt_rear', 'lats', 'upper_back', 'triceps', 'glutes', 'hamstrings', 'calves'];
/** その部位がよく見える向き */
export const sideOf = (muscle: Muscle | null): 'front' | 'back' => (muscle && BACK.includes(muscle) ? 'back' : 'front');

/** 同じ選び方か（補助の順はちがってもよい） */
export const sameParts = (a: Parts, b: Parts): boolean =>
  a.primary === b.primary && a.secondary.length === b.secondary.length && a.secondary.every(m => b.secondary.includes(m));
