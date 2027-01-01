// 種目の名前の左に置く、小さな丸い体の絵。主の部位に寄せて、そこだけ光らせる。
// 一覧に何十も並ぶので、AvatarStill ではなく、同じ絵を2〜3枚重ねるだけにする
import type { CSSProperties } from 'react';
import { sideFor } from '../../avatar/avatar-still.tsx';
import { FRAME } from '../../avatar/frame.ts';
import { STILL, stillUrl, type Box } from '../../avatar/still/data.ts';
import type { Muscle } from '../../muscles.ts';

/** 丸の真ん中に置く点と、丸に入れる幅（FRAME の単位）。左右にある小さい部位は、片方に寄せる */
const VIEW: Record<Muscle | 'none', readonly [x: number, y: number, span: number]> = {
  chest: [300, 340, 330], delt_front: [405, 315, 230], delt_side: [425, 325, 230], delt_rear: [415, 335, 250],
  lats: [300, 450, 360], upper_back: [300, 330, 350], erector: [300, 475, 340], biceps: [430, 435, 240], triceps: [425, 440, 250], forearm: [455, 590, 260],
  abs: [300, 530, 340], glutes: [300, 640, 340], quads: [300, 870, 400], hamstrings: [300, 880, 400], calves: [300, 1075, 400],
  none: [300, 300, 520],
};
const pct = (v: number): string => `${v * 100}%`;
const place = ([left = 0, top = 0, width = 0, height = 0]: Box): CSSProperties => ({ position: 'absolute', left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%`, maxWidth: 'none' });

/** 飾りなので、読み上げない（部位の名前は、となりに字で書く）。大きさは className で（例: size-12） */
export function PartMark({ muscle, className = 'size-12' }: { muscle: Muscle | null; className?: string }) {
  const [x, y, span] = VIEW[muscle ?? 'none'];
  const side = sideFor(muscle ? [muscle] : []), art = STILL[side], lit = muscle && art.muscles[muscle];
  return (
    <span
      className={`relative block flex-none overflow-hidden rounded-full bg-[radial-gradient(circle_at_50%_30%,#1d5fc6,#0a2a63_85%)] ${muscle ? '' : 'opacity-60'} ${className}`}
      style={{ boxShadow: '0 0 0 1px rgb(150 196 255 / .28)' }} aria-hidden="true"
    >
      <span className="absolute" style={{ width: pct(FRAME.width / span), height: pct(FRAME.height / span), left: pct(.5 - x / span), top: pct(.5 - y / span) }}>
        <img src={stillUrl(side)} alt="" draggable={false} decoding="async" style={place(art.base)} />
        {lit && <img src={stillUrl(`${side}-${muscle}-warm`)} alt="" draggable={false} decoding="async" style={place(lit.warm)} />}
        {lit && <img src={stillUrl(`${side}-${muscle}-hot`)} alt="" draggable={false} decoding="async" style={place(lit.hot)} />}
      </span>
    </span>
  );
}
