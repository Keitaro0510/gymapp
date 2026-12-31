// 種目の動きを見せる舞台（画面の上の6割）と、その操作。
// 3D（player.ts）はあとから読む。来るまで・使えないときは、静止画の体を見せる。ここでは three を読まない
import { useEffect, useRef, useState } from 'react';
import type { JSX, PointerEvent } from 'react';
import { AvatarStill, StillBody, sideFor, useReducedMotion } from '../avatar/avatar-still.tsx';
import type { Levels } from '../coach/types.ts';
import { MUSCLE_LABEL } from '../muscles.ts';
import type { Muscle, Parts } from '../muscles.ts';
import { Chip, GhostButton, Icon, useActive } from '../react/index.ts';
import { loadMove } from './index.ts';
import type { Player } from './player.ts';
import type { FormInfo } from './types.ts';

const START_AFTER = 380;   // 画面が右から入り終わるまで、3Dを作り始めない（作る間は、画面が一瞬止まるため）
const RETRY_AFTER = 800;
const wait = (ms: number) => new Promise<void>(done => { setTimeout(done, ms); });
/** アプリが表にもどるまで待つ（iPhone は、裏にいる間に 3D を片付けることがある。裏では作り直さない） */
const inFront = () => new Promise<void>(done => {
  const look = () => { if (document.visibilityState !== 'hidden') { document.removeEventListener('visibilitychange', look); done(); } };
  document.addEventListener('visibilitychange', look); look();
});

/** 部位の光。主に使う所は強く、補助は半分 */
const lit = (primary: Muscle | null | undefined, secondary: readonly Muscle[] = []): Levels =>
  Object.fromEntries([...secondary.map(m => [m, 0.45]), ...(primary ? [[primary, 1]] : [])]) as Levels;

/** 種目の名前。読み上げは SubPage の題がするので、ここは見た目だけ */
const Title = ({ ex }: { ex: string }) => <p className={`title ${ex.length > 12 ? 'long' : ''}`} aria-hidden="true">{ex}</p>;

/** 動きがまだない種目の舞台。使う部位が光る、静止画の体 */
export function NoBody({ ex, parts }: { ex: string; parts: Parts | undefined }): JSX.Element {
  return (
    <section className="form-stage none">
      <i className="form-light" />
      <header className="form-head"><Title ex={ex} /></header>
      <div className="form-room"><AvatarStill side={sideFor(parts?.primary ? [parts.primary] : [])} levels={lit(parts?.primary, parts?.secondary)} /></div>
    </section>
  );
}

let turned = false; // 一度でも指で回したら、もう「回せます」と言わない（アプリを開き直すまで）

export interface FormBodyProps {
  ex: string;
  info: FormInfo;
  /** 名前の違う、近い動きを見せているとき */
  near: boolean;
  /** 上にシートが重なっている（止める） */
  covered: boolean;
  /** くり返しが始まるたびに呼ぶ（0 から。動きが使えなくなったら -1） */
  onRep(rep: number): void;
}

export function FormBody({ ex, info, near, covered, onRep }: FormBodyProps): JSX.Element {
  const reduced = useReducedMotion(), active = useActive() && !covered;
  const [phase, setPhase] = useState<'wait' | 'live' | 'lost'>('wait');
  const [round, setRound] = useState(0);            // 作り直すたびに増える
  const [playing, setPlaying] = useState(!reduced);
  const [slow, setSlow] = useState(false);
  const [words, setWords] = useState('');
  const [hint, setHint] = useState(!turned);
  const now = useRef({ playing, slow, active, onRep });
  now.current = { playing, slow, active, onRep };
  const box = useRef<HTMLDivElement>(null), room = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLElement>(null), dot = useRef<HTMLElement>(null), way = useRef<HTMLElement>(null), range = useRef<HTMLInputElement>(null);
  const player = useRef<Player | null>(null);

  useEffect(() => {
    let gone = false, shownAt = 0, last = -1;
    const [canvas, space] = [box.current!, room.current!];
    const end = () => { gone = true; player.current?.dispose(); player.current = null; };
    const lost = () => {
      if (gone) return;
      end(); now.current.onRep(-1);
      // 見せていたものが途中で失われたときは、自分で作り直す。作り直したものがすぐに失われたら、あきらめて知らせる
      if (shownAt && (round === 0 || performance.now() - shownAt > 5000)) { setPhase('wait'); setRound(round + 1); } else setPhase('lost');
    };
    const start = async () => {
      // 大きい道具（three）は、先にそれだけを読む。Safari は、中の部品を一度読めないと、つながったあとも、その親を読み直せない（「もう一度」が効かなくなる）
      const load = Promise.all([loadMove(info.id), import('three').then(() => import('./player.ts'))]);
      load.catch(() => { /* 下の await で受ける */ });
      await wait(round ? RETRY_AFTER : START_AFTER);
      const [move, { createPlayer }] = await load;
      await inFront();
      if (gone) return;
      const made = await createPlayer(canvas, move, {
        room: space, reducedMotion: reduced, onLost: lost,
        onBeat(u, effort, rep) {
          if (gone) return;
          // 毎コマ変わるものは、React を通さずに書く（transform と opacity だけ）
          if (light.current) light.current.style.opacity = String(0.45 + effort * 0.5);
          if (dot.current) dot.current.style.opacity = String(effort);
          if (way.current) way.current.style.transform = `translateX(${u * 100}%)`;
          if (!now.current.playing && range.current) range.current.valueAsNumber = Math.round(u * 100);
          if (now.current.playing && rep !== last) { last = rep; now.current.onRep(rep); if (rep === 2) setHint(false); }
        },
      });
      if (gone) { made.dispose(); return; }
      player.current = made;
      setWords(made.words);
      if (!now.current.active) made.pause();
      if (now.current.playing) made.play(now.current.slow ? 0.5 : 1); else made.seek(0);
      // 最初の1枚が描けてから、静止画と入れ替える
      requestAnimationFrame(() => requestAnimationFrame(() => { if (!gone) { shownAt = performance.now(); setPhase('live'); } }));
    };
    start().catch((e: unknown) => { console.warn('種目の動きを読めませんでした。静止画で続けます', e); lost(); });
    return end;
  }, [info.id, reduced, round]);

  useEffect(() => { if (active) player.current?.resume(); else player.current?.pause(); }, [active]);

  const toggle = () => { setPlaying(!playing); player.current?.play(playing ? 0 : slow ? 0.5 : 1); };
  const pace = () => { setSlow(!slow); if (playing) player.current?.play(slow ? 1 : 0.5); };
  const seek = (u: number) => { setPlaying(false); player.current?.seek(u); };
  /** 「始め ―●― 終わり」をなぞる。端の近くは、ぴったりの姿勢にする（「始め」「終わり」の字を押したときも） */
  const scrub = (e: PointerEvent<HTMLElement>) => {
    const down = e.type === 'pointerdown', near = down ? 0.14 : 0.03;
    if (down) e.currentTarget.setPointerCapture(e.pointerId); else if (!e.buttons) return;
    const line = e.currentTarget.firstElementChild!.getBoundingClientRect(), u = (e.clientX - line.left) / line.width;
    seek(u < near ? 0 : u > 1 - near ? 1 : u);
  };

  return (
    <section className={`form-stage ${phase}`}>
      <i ref={light} className="form-light" />
      <div ref={box} className="form-canvas" onPointerMove={e => { if (hint && e.buttons) { turned = true; setHint(false); } }} />
      <header className="form-head">
        <Title ex={ex} />
        {near && <p className="near">近い動き　{info.label}</p>}
        <p className="part"><i><i ref={dot} /></i>{MUSCLE_LABEL[info.primary]}{info.secondary.length > 0 && <small>補助　{info.secondary.slice(0, 2).map(m => MUSCLE_LABEL[m]).join('・')}{info.secondary.length > 2 && ' ほか'}</small>}</p>
      </header>
      <div ref={room} className="form-room" role="img" aria-label={`${info.label}の動き。${words}`}>
        <div className="form-still"><div><StillBody side={sideFor([info.primary])} levels={lit(info.primary, info.secondary)} /></div></div>
      </div>
      {phase === 'wait' && <p key="wait" className="form-hint" role="status">動きを読んでいます</p>}
      {phase === 'live' && <p key="turn" className={`form-hint ${hint ? '' : 'gone'}`} aria-hidden="true"><Icon name="turn" size={18} />指で回せます</p>}
      {phase === 'lost'
        ? <div className="form-lost" role="status">
          <p>{navigator.onLine ? '体の動きを出せません' : '圏外で、動きを読めません'}</p>
          <GhostButton small icon="refresh" onClick={() => { setPhase('wait'); setRound(round + 1); }}>もう一度</GhostButton>
        </div>
        : <div className="form-ctrl">
          <button type="button" className="form-play" aria-label={playing ? '止める' : '動かす'} onClick={toggle}>
            {playing ? <svg className="icon" viewBox="0 0 24 24" width={28} height={28} aria-hidden="true"><path d="M8.8 6v12M15.2 6v12" strokeWidth="2.4" /></svg> : <Icon name="play" size={28} />}
          </button>
          <div className="form-rail" onPointerDown={scrub} onPointerMove={scrub}>
            <i className="line" /><i ref={way} className="way"><i /></i>
            <span>始め</span><span>終わり</span>
            <input ref={range} type="range" className="sr-only" aria-label="動きの位置。0が始め、100が終わりの姿勢" min={0} max={100} step={10} defaultValue={0} onChange={e => seek(e.target.valueAsNumber / 100)} />
          </div>
          <Chip selected={slow} onClick={pace} className="form-slow">ゆっくり</Chip>
        </div>}
    </section>
  );
}
