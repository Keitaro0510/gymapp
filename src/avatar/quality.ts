// 動き続ける画面（フォーム）で、遅い端末だけ、描く細かさを自動で落とす段取り（three を読まない）。

/** 描く細かさの段。pixels は画素の比（devicePixelRatio）の上限、glow は、光のにじみを描く画面を何分の1にするか。ふつうは最初の段のまま */
export const QUALITY = [{ pixels: 2, glow: 4 }, { pixels: 1.5, glow: 5 }, { pixels: 1.1, glow: 6 }] as const;
const SLOW = 21;               // 1コマがこれより長い（ms）と、かくついて見える（1秒60コマなら 16.7）
const SKIP = 8, COUNT = 40;    // 切りかえた直後の8コマは数えず、続く40コマの真ん中の値で決める

export interface Tuner {
  /** いまの段（QUALITY の番号） */
  readonly level: number;
  /** 続けて描いた1コマの時間（ms）を渡す。段が変わったら true */
  add(ms: number): boolean;
}

/** 遅ければ1段ずつ軽くする。軽くしても速くならないとき（電池の節約で、もともと1秒30コマのときなど）は、元に戻して終わる */
export function createTuner(): Tuner {
  let level = 0, done = false, before = 0, times: number[] = [];
  return {
    get level() { return level; },
    add(ms) {
      if (done || times.push(ms) < SKIP + COUNT) return false;
      const usual = times.slice(SKIP).sort((a, b) => a - b)[COUNT / 2]!, helped = !before || usual < before * 0.85;
      times = []; before = usual;
      if (helped && usual > SLOW && level < QUALITY.length - 1) { level++; return true; }
      done = true;
      if (helped) return false;
      level--;
      return true;
    },
  };
}
