// 種目のページの上: いちばん重い記録と、効く所が光る体。部位の名前から、体のその場所へ線を引く
import { AvatarStill, sideFor } from '../../avatar/avatar-still.tsx';
import { FRAME } from '../../avatar/frame.ts';
import { STILL } from '../../avatar/still/data.ts';
import { kgText } from '../../coach/history.ts';
import { FormButton } from '../../forms/form-page.tsx';
import type { ExerciseInfo } from '../../gym-rows.ts';
import { MUSCLE_LABEL } from '../../muscles.ts';
import { BigNumber, Icon } from '../../react/index.ts';
import { partLevels } from './parts-edit.ts';
import { dateText, type Best } from './recent.ts';

/** 体を置く箱（画面の右に寄せる）と、枠（FRAME）を写す倍率 */
const BOX = { width: 236, height: 330 }, SCALE = .5;
const LEFT = (BOX.width - FRAME.width * SCALE) / 2;
/** 部位の名前の下の線の高さ */
const LINE_Y = 232;
/** 幅のせまい画面では、体を少し右へ寄せる（左の数字に重ならないように） */
const SHIFT = 'min(0px, (100vw - 390px) * .6)';

/** 数字のけた数で、字の大きさを変える（左の空いた所に入るように） */
const numberSize = (text: string): string => (text.length <= 2 ? 'text-[100px]' : text.length === 3 ? 'text-[72px]' : text.length === 4 ? 'text-[64px]' : 'text-[50px]');

export function Hero({ info, best, now, onParts }: { info: ExerciseInfo; best: Best | null; now: Date; onParts(): void }) {
  const { primary, secondary } = info;
  const side = sideFor(primary ? [primary] : []);
  const [x = 0, y = 0] = (primary && STILL[side].muscles[primary]?.left) || [];
  const shift = Math.max(BOX.height - FRAME.height * SCALE, Math.min(8, 188 - y * SCALE)); // 効く所が、箱の真ん中あたりに来るように
  const spot = [LEFT + x * SCALE, y * SCALE + shift] as const;
  const fade = `linear-gradient(${shift < 0 ? 'transparent, #000 18%' : '#000'}, #000 60%, transparent 96%)`;
  const value = best ? best.kg || best.reps : 0, text = kgText(value);
  return (
    <div className="relative -mx-5 -mt-2 min-h-[330px] px-5">
      {/* data-scroll-x: 体の絵は、わざと右にはみ出させて、この箱で切り取っている（画面テストの、はみ出しの検査から外す） */}
      <div data-scroll-x="" className="absolute top-0 overflow-hidden" style={{ ...BOX, right: SHIFT, maskImage: fade, WebkitMaskImage: fade }} onClick={onParts}>
        <div className="absolute top-0 transition-transform duration-500 ease-out" style={{ left: LEFT, transform: `translateY(${shift}px)` }}>
          <AvatarStill side={side} levels={partLevels(info)} className="h-[690px] w-[300px]" />
        </div>
      </div>
      {primary && (
        <svg className="pointer-events-none absolute top-0 fill-none stroke-snow/80" style={{ right: SHIFT }} width={BOX.width} height={BOX.height} aria-hidden="true">
          <path d={`M0 ${LINE_Y}L${spot[0] - 5} ${spot[1] + 5}`} />
          <circle cx={spot[0]} cy={spot[1]} r="7" /><circle cx={spot[0]} cy={spot[1]} r="2" className="fill-snow stroke-none" />
        </svg>
      )}
      <div className="pointer-events-none relative h-[178px] pt-2">
        <p className="text-14 text-ice">{best && !best.kg ? '最多回数' : '最高重量'}</p>
        {best
          ? <>
            <div className="flex h-[92px] items-center"><BigNumber value={value} decimals={text.split('.')[1]?.length ?? 0} unit={best.kg ? 'kg' : '回'} className={`whitespace-nowrap ${numberSize(text)}`} /></div>
            <p className="text-14 whitespace-nowrap text-ice">{best.kg > 0 && `${best.reps}回　`}{dateText(best.date, now)}</p>
          </>
          : <><p className="num flex h-[92px] items-center text-[64px] opacity-45" aria-hidden="true">–</p><p className="text-14 text-ice">1回目の記録から出ます</p></>}
      </div>
      <button type="button" className="relative block text-left" style={{ width: `calc(100% + 20px - ${BOX.width}px - ${SHIFT})` }} onClick={onParts} aria-label={primary ? `部位を変える。主に${MUSCLE_LABEL[primary]}${secondary.length ? `、補助に${secondary.map(m => MUSCLE_LABEL[m]).join('・')}` : ''}` : '部位を選ぶ'}>
        <span className="flex h-[54px] flex-col justify-end border-b border-snow/80 pb-1.5" style={{ height: LINE_Y - 178 }}>
          <span className="flex items-center gap-1 text-13 text-ice">{primary ? '主に効く所' : '部位が未設定'}<Icon name="edit" size={15} /></span>
          <span className="text-17 leading-tight font-semibold whitespace-nowrap">{primary ? MUSCLE_LABEL[primary] : '部位を選ぶ'}</span>
        </span>
        {secondary.length > 0 && <span className="mt-2 block text-13 text-ice">補助　{secondary.map((m, i) => <span key={m} className="inline-block">{MUSCLE_LABEL[m]}{i < secondary.length - 1 && '・'}</span>)}</span>}
      </button>
      <FormButton ex={info.name} className="absolute right-5 bottom-0" />
    </div>
  );
}
