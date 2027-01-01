// 種目の動きを、3Dの体にくり返させる。体・器具・カメラ・時間をつなぐ所。
// three を読むので、画面（form-body.tsx）からは import() で、あとから読む
import { createFormStage } from '../avatar/form-stage.ts';
import type { FormCamera } from '../avatar/form-stage.ts';
import { createProps } from '../avatar/props.ts';
import { frameMove } from './camera.ts';
import { describeMove } from './describe.ts';
import { DEG } from './math.ts';
import { clock, find, glow, poseAt, stepOf } from './motion.ts';
import type { Move, Step } from './motion.ts';
import { makeFrame } from './rig.ts';

export interface PlayerOptions {
  /** 体を収める所。canvas は、これより広い box いっぱいに描く（寄せたときに、途中で切れないように） */
  room: HTMLElement;
  reducedMotion: boolean;
  /** 1コマごと: 進み具合（0 = 始めの姿勢、1 = 終わりの姿勢）・力の入れぐあい（0〜1）・場面・何回目か（0 から） */
  onBeat(u: number, effort: number, step: Step, rep: number): void;
  /** 3D が使えなくなった。このあとは dispose だけを呼ぶ */
  onLost(): void;
}

export interface Player {
  /** 始めと終わりの姿勢を、短い言葉にしたもの（読み上げ用） */
  readonly words: string;
  /** 見え始めるときに、1度だけ呼ぶ。少し横の、離れた所から回り込んで、見やすい向きで止まる */
  enter(): void;
  /** くり返す。speed は 1 がふつう、0.5 が半分の速さ、0 で止まる。急に変えず、なめらかに変わる */
  play(speed: number): void;
  /** 進み具合 u の姿勢にして、止める。続けて呼んで、なぞって動かせる（小さいほうへなぞると、戻りの動きになる） */
  seek(u: number): void;
  pause(): void;
  resume(): void;
  dispose(): void;
}

export async function createPlayer(box: HTMLElement, { info, at }: Move, o: PlayerOptions): Promise<Player> {
  const words = describeMove(at), stage = await createFormStage(box, { room: o.room, reducedMotion: o.reducedMotion, onLost: o.onLost });
  const props = createProps(), frame = makeFrame(), time = clock(info.tempo);
  stage.props.add(props.object); stage.aim(info.light ?? {});

  /** 体が room に収まるカメラ。canvas が room より広い分だけ離れて、狙いをずらす */
  function fit(): FormCamera {
    const h = box.clientHeight || 1, room = o.room.clientHeight || h, spot = frameMove(at, info.view, box.clientWidth / room || 1);
    box.style.setProperty('--head', `${o.room.offsetTop}px`); // 高いマシンの柱は、題のうしろで消える（form-page.css）
    const distance = spot.distance * h / room, metersPerPx = 2 * distance * Math.tan(10 * DEG) / h, [x, y, z] = spot.target;
    return { ...spot, distance, target: [x, y - (h / 2 - o.room.offsetTop - room / 2) * metersPerPx, z] };
  }

  let t = 0, rep = 0;                 // 1回の動きの中の時刻（秒）と、何回目か
  let speed = 0, want = 0;            // いまの速さと、なりたい速さ
  let goal: number | null = null;     // seek の行き先（時刻）
  let drag: { back: boolean; edge: number } | null = null; // なぞっている向き（戻りか）と、その向きで、いちばん先まで行った所。再生したら忘れる
  let light = time.at(0).effort;      // いま見せている光（途中の姿勢へ飛んでも、急に変わらないように、なめらかに追う）
  function show(u: number): void {
    const { rig, gear } = poseAt(at, u, frame);
    stage.setFrame(rig.frame); stage.setLevels(glow(info, light)); props.update(gear, rig.frame, at);
    o.onBeat(u, light, stepOf(time.at(goal ?? t)), rep); // なぞっている間は、行き先の場面（途中の場面を、ちらっと通らない）
  }
  /** a を b へ、なめらかに近づける。near より近ければ b */
  const toward = (a: number, b: number, k: number, near: number): number => (o.reducedMotion || Math.abs(b - a) < near ? b : a + (b - a) * (1 - Math.exp(-k)));
  function tick(seconds: number): void {
    if (goal !== null) { t = toward(t, goal, seconds * 28, 0.004); if (t === goal) goal = null; }
    else {
      speed = toward(speed, want, seconds * 12, 0.02);
      t += seconds * speed;
      if (t >= time.period) { t -= time.period; rep++; }
    }
    const { u, effort } = time.at(t);
    light = toward(light, effort, seconds * 14, 0.01);
    if (goal === null && !speed && light === effort) stage.onFrame(null); // 止まったら、描くのもやめる（指で回したときだけ描く）
    show(u);
  }
  /** 行き（back なら戻り）の途中で、進み具合が u になる時刻 */
  function timeOf(u: number, back: boolean): number {
    const { out, hold, back: length } = info.tempo, turn = out + hold, [start, end] = back ? [turn + length, turn] : [0, out];
    return u <= 0 ? start : u >= 1 ? end : find(start, end, x => time.at(x).u - u);
  }

  let size = '';
  const sized = new ResizeObserver(() => {
    const next = [box.clientWidth, box.clientHeight, o.room.clientHeight].join();
    if (size && next !== size) stage.setCamera(fit(), true);
    size = next;
  });
  sized.observe(box); sized.observe(o.room);
  // 床の輪は、はじめに渡した姿勢の真ん中に置かれる。動きの真ん中の姿勢を先に渡しておくと、体が大きく進む種目でも、輪が動かない
  stage.setFrame(poseAt(at, 0.5, frame).rig.frame);
  show(0);
  // 見え始めるまで、少し横の、離れた所で待つ（enter で回り込む）
  const spot = fit();
  stage.setCamera(o.reducedMotion ? spot : { ...spot, yaw: spot.yaw - 42, distance: spot.distance * 1.18 }, true);

  return {
    words,
    enter: () => stage.setCamera(fit()),
    play(to) { goal = drag = null; want = to; stage.onFrame(tick); },
    seek(u) {
      const now = time.at(t);
      drag ??= { back: now.phase === 'back', edge: now.u };
      // 指が向きを変えたら、行きと戻りを入れかえる（体の動く向きに合うコツが光る）。わずかなふるえでは変えない。
      // 始めまでもどっていれば、その先は行きしかないので、すぐに変える（待つと、動き出しで一瞬「戻り」のコツが光る）
      if (drag.back ? u > drag.edge + (drag.edge > 0 ? 0.04 : 0) : u < drag.edge - 0.04) drag = { back: !drag.back, edge: u };
      else drag.edge = drag.back ? Math.min(drag.edge, u) : Math.max(drag.edge, u);
      t = timeOf(now.u, drag.back); goal = timeOf(u, drag.back); speed = want = 0; stage.onFrame(tick);
    },
    pause: () => stage.pause(), resume: () => stage.resume(),
    dispose() { sized.disconnect(); props.dispose(); stage.dispose(); },
  };
}
