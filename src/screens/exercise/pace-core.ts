// レストと刻みの、書き方と決まり。DOM にも通信にも触れない

/** 刻みとして覚えられる範囲（kg。src/settings.ts と同じ） */
export const STEP_MIN = 0.1, STEP_MAX = 50;

/** 45秒・1分・1分30秒 */
export function durationText(sec: number): string {
  const m = Math.floor(sec / 60), s = Math.round(sec % 60);
  return `${m ? `${m}分` : ''}${s || !m ? `${s}秒` : ''}`;
}

/** key を除いた写し */
export function without(map: Readonly<Record<string, number>>, key: string): Record<string, number> {
  return Object.fromEntries(Object.entries(map).filter(([k]) => k !== key));
}
