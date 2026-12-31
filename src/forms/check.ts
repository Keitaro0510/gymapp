// 動きの確かめ（three を読まない）。checkMove(動き) が、おかしい所を日本語の文で返す。なければ空。
// 体は shape.ts の球、器具は gear.ts の棒と箱で見る。使い方と、文の意味は README.md
import { anglesOf } from './angles.ts';
import type { Angles, ArmAngles, LegAngles } from './angles.ts';
import { distanceTo, placed } from './gear.ts';
import type { Part } from './gear.ts';
import { add, addScaled, clamp, cross, dist, dot, lerp, norm, qAngle, qInv, qMul, qRot, scale, sub, DEG, IDENTITY } from './math.ts';
import { clock, poseAt } from './motion.ts';
import type { Move, Scene } from './motion.ts';
import type { Rig, SideName } from './rig.ts';
import { BALLS, ballsOf, PART_LABEL } from './shape.ts';
import type { Ball, BodyPart } from './shape.ts';
import { JOINTS } from './skeleton.ts';
import type { JointName, Vec3 } from './skeleton.ts';

// ---------- しきい値（長さは cm、角度は度） ----------

export const LIMIT = {
  /** 手足の先と、行き先のずれ。5mm までは画面で見えない */
  miss: 0.5,
  /** 握りの中心と棒のずれ・手の向きと棒の向きのずれ・棒に沿ったすべり */
  grip: 1, gripTurn: 20, gripSlide: 2,
  /** 床や台に置いた足の、浮き沈みと動き */
  foot: 0.5,
  /** touch に書いた所のすき間。球の体は皮ふより 0.5〜1cm 小さいので、その分を入れて */
  touch: 2,
  /** 器具が体に入る深さ。球の体と皮ふのずれが 1cm くらいある。肉の厚い所（soft）は、押されてへこむ分も。pad は、体を預けたクッションが沈む分 */
  hard: 1.5, soft: 2, pad: 3.5,
  /** 体どうし。太ももと胴（lap）は深く曲げると、上腕と胴（armpit）は腕を下ろすと、本物でも押し合ってつぶれる */
  self: 2, lap: 3.5, armpit: 3.5,
  /** 器具が床に入る深さ */
  floor: 0.5,
  /** 1/60秒で動く距離（4.2cm = 2.5m/秒。ふつうの種目は 1.2m/秒まで）・回る角度・なめらかな動きからのずれ（位置と、回り方） */
  step: 4.2, spin: 10, jerk: 0.42, twitch: 3,
  /** 重心が、足の裏の外へ出る長さ。体も器具も、だいたいの重さで計算する */
  balance: 1,
} as const;

/**
 * 関節の、人に無理のない範囲。整形外科の標準（関節可動域表示ならびに測定法 2022年改訂・AAOS）をもとに、
 * 種目を測った論文で標準をこえる所だけ広げた（出典の一覧は README.md）。
 * [いまの値, 下の限り, 上の限り, 下をこえたときの言葉, 上をこえたときの言葉]
 */
type Range = readonly [value: number, lo: number, hi: number, low: string, high: string];
function armRanges(a: ArmAngles, gripping: boolean): Range[] {
  const out = clamp(-a.across, 0, 45);
  return [
    // 伸びきる手前で止める。MAX_STRETCH（約7度）より伸びるのは、角度で決める書き方のときだけ
    [a.elbow, 6, 150, '肘が伸びきっている', '肘の曲げすぎ'],
    // 後ろへ: 標準 50、ディップの実測 68〜78。真横へ開いたとき 標準 30（押す種目で 45 まで）、頭の上では 20
    [a.behind, -90, a.raise > 90 ? 45 - (25 * (a.raise - 90)) / 90 : 75 - (30 * out) / 45, '', '上腕を後ろへ引きすぎ'],
    [a.across, -90, 50, '', '上腕を、胸の前で内へ入れすぎ'],
    // 標準の範囲が ±80 になるように測っている（angles.ts）。バーを担ぐと、外へ 90 くらいになる
    [a.twist, -100, 100, '上腕を内へひねりすぎ', '上腕を外へひねりすぎ'],
    [a.turn, -10, 190, '前腕を外へひねりすぎ（手のひらが上を通りこす）', '前腕を内へひねりすぎ（手のひらが外を通りこす）'],
    // 標準 掌屈 90・背屈 70。床に手をつくと、背屈は 90 くらい。重りを握ったままは、もっとせまい
    [a.wrist, gripping ? -45 : -80, gripping ? 60 : 95, '手首を手のひらの側へ折りすぎ', '手首を手の甲の側へ折りすぎ'],
    // 標準 橈屈 25・尺屈 55。棒は手のひらに斜めに渡せるので、親指の側は 20 ゆるめる
    [a.wristSide, -45, 55, '手首を親指の側へ折りすぎ', '手首を小指の側へ折りすぎ'],
    // 標準 挙上 20・引き下げ 10・屈曲 20・伸展 20。腕を上げた分（自動で上がる）は入れない
    [a.bladeUp, -15, 25, '肩の下げすぎ', '肩のすくめすぎ'],
    [a.bladeBack, -25, 25, '肩甲骨を前へ出しすぎ', '肩甲骨の寄せすぎ'],
  ];
}
function legRanges(l: LegAngles, planted: boolean): Range[] {
  return [
    [l.knee, 6, 150, '膝が伸びきっている', '膝の曲げすぎ'],
    // 標準 屈曲 125・伸展 15〜30、深いスクワットの実測 124〜130。膝が伸びていると、ももの裏が張って浅くなる
    [l.hip, -30, Math.min(140, 105 + 0.5 * l.knee), '股関節を後ろへ伸ばしすぎ', '股関節の曲げすぎ'],
    [l.hipOpen, -30, 50, '太ももを内へ閉じすぎ', '太ももを外へ開きすぎ'],
    [l.hipTwist, -45, 55, '太ももを内へひねりすぎ', '太ももを外へひねりすぎ'],
    // 標準 背屈 20・底屈 45。体重をかけると 背屈は 35〜45、つま先立ちや足の甲を寝かせると 底屈は 60 くらいまで
    [l.ankle, -65, 42, '足首の伸ばしすぎ', '足首の曲げすぎ（すねが前へ倒れすぎ）'],
    [l.footRoll, -30, 25, '足の裏が内を向きすぎ', '足の裏が外を向きすぎ'],
    ...(planted && l.knee > 30 ? [[l.footTwist, -30, 30, '膝が、つま先より外を向きすぎ', '膝が、つま先より内を向きすぎ'] as const] : []),
  ];
}
function trunkRanges({ trunk: t }: Angles, rig: Rig): Range[] {
  const joints = (['pelvis', 'spine1', 'spine2', 'chest'] as const).map(j => rig.rot(j)), fold = Math.max(...joints.slice(1).map((q, i) => qAngle(joints[i]!, q)));
  return [
    // 標準 屈曲 45（AAOS 80）・伸展 30・側屈 50・回旋 40
    [t.spine, -35, 70, '背中の反りすぎ', '背中の丸めすぎ'],
    [Math.abs(t.side), 0, 40, '', '体を横へ曲げすぎ'], [Math.abs(t.twist), 0, 45, '', '体のひねりすぎ'],
    [fold, 0, 35, '', '背骨が1か所だけで折れている'],
    // 標準 屈曲 60・伸展 50・側屈 50・回旋 60
    [t.neck, -50, 60, '首の反らしすぎ', 'あごの引きすぎ'],
    [Math.abs(t.neckSide), 0, 50, '', '首を横へ倒しすぎ'], [Math.abs(t.look), 0, 70, '', '首のひねりすぎ'],
  ];
}

// ---------- 見つけたことを、文にまとめる ----------

const SIDES: readonly SideName[] = ['L', 'R'];
/** 左右の言い方。both は、左右で同じことが起きているとき */
interface Who { of: string; same: string; other: string }
const WHO: Readonly<Record<SideName | 'C' | 'both', Who>> = {
  L: { of: '左の', same: '左の', other: '右の' }, R: { of: '右の', same: '右の', other: '左の' },
  C: { of: '', same: '', other: '' }, both: { of: '左右の', same: '同じ側の', other: '反対側の' },
};
type Say = (who: Who, worst: string) => string;
interface Trouble { key: string; side: SideName | 'C'; say: Say; unit: string; limit: string; hits: Map<number, { value: number; over: number }> }

const show = (x: number, digits: number): string => String(Number(x.toFixed(digits)));
/** 「左のダンベル」「右のダンベル」は、左右をまとめて言えるように、側と名前に分ける */
const splitSide = (name: string): [SideName | null, string] => (name.startsWith('左の') ? ['L', name.slice(2)] : name.startsWith('右の') ? ['R', name.slice(2)] : [null, name]);
/** side の側から見た、器具の呼び方 */
const call = (name: string, side: SideName | 'C'): { key: string; of(w: Who): string } => {
  const [own, plain] = splitSide(name);
  return !own ? { key: name, of: () => name } : own === side ? { key: `同${plain}`, of: w => w.same + plain } : { key: `反${plain}`, of: w => w.other + plain };
};

/** 同じ問題を、続いた u ごとに1つの文にする。左右で同じなら、それも1つにする */
function notebook(us: readonly number[]) {
  const troubles = new Map<string, Trouble>(), once = new Set<string>();
  const worstOf = (t: Trouble): { value: number; at: number } => {
    const [at, { value }] = [...t.hits].reduce((a, b) => (b[1].over > a[1].over + 1e-6 ? b : a));
    return { value, at };
  };
  const spans = (t: Trouble): number[][] => {
    const out: number[][] = [];
    for (const i of [...t.hits.keys()].sort((a, b) => a - b)) { const last = out[out.length - 1]; if (last && i - last[last.length - 1]! <= 2) last.push(i); else out.push([i]); }
    return out;
  };
  const line = (t: Trouble, who: Who): string => {
    const { value, at } = worstOf(t), digits = t.unit === 'cm' ? 1 : 0, all = [...t.hits.values()].map(h => h.over);
    const where = t.hits.size === us.length && us.length > 1 ? 'ずっと' : `u=${spans(t).map(s => [s[0]!, s[s.length - 1]!].map(i => show(us[i]!, 2))).map(([a, b]) => (a === b ? a : `${a}〜${b}`)).join('、')}`;
    const peak = where.includes('〜') || (where === 'ずっと' && Math.max(...all) > Math.min(...all) + 0.05 * Math.abs(value)) ? `。最大は u=${show(us[at]!, 2)}` : '';
    return `${t.say(who, `${show(value, digits)}${t.unit}`)}（${t.limit ? `${t.limit}まで。` : ''}${where}${peak}）`;
  };
  return {
    /** us[i] で、value が限りを over だけこえている（over ≤ 0 なら、何もしない） */
    note(i: number, side: SideName | 'C', key: string, value: number, over: number, unit: 'cm' | '度', limit: number | null, say: Say): void {
      if (!(over > 0)) return;
      let t = troubles.get(key + side);
      if (!t) troubles.set(key + side, t = { key, side, say, unit, limit: limit === null ? '' : `${show(limit, unit === 'cm' ? 1 : 0)}${unit}`, hits: new Map() });
      const old = t.hits.get(i);
      if (!old || over > old.over) t.hits.set(i, { value, over });
    },
    say(text: string): void { once.add(text); },
    lines(): string[] {
      const out: string[] = [];
      for (const t of troubles.values()) {
        const twin = t.side === 'C' ? undefined : troubles.get(t.key + (t.side === 'L' ? 'R' : 'L'));
        const alike = twin && Math.abs(worstOf(twin).value - worstOf(t).value) <= 0.1 + 0.05 * Math.abs(worstOf(t).value) && Math.abs(twin.hits.size - t.hits.size) <= 2;
        if (alike && t.side === 'R') continue;
        out.push(line(t, WHO[alike ? 'both' : t.side]));
      }
      return [...once, ...out];
    },
  };
}
type Notebook = ReturnType<typeof notebook>;

// ---------- 見るもの ----------

/** 置いたあとの部品 */
interface Piece { name: string; part: Part; index: number }
interface Sample { rig: Rig; scene: Scene; pieces: Piece[]; angles: Angles; balls: ReturnType<typeof ballsOf> }

/** 画面と同じ速さで、1/60秒ずつ。戻りは行きを逆にたどるだけなので、短い（速い）ほうだけを見る */
function samplesOf({ info: { tempo }, at }: Move): { us: number[]; samples: Sample[] } {
  const { out, hold, back } = tempo, [from, time] = out <= back ? [0, out] : [out + hold, back], n = Math.max(2, Math.ceil(time * 60)), beat = clock(tempo);
  const us = Array.from({ length: n + 1 }, (_, k) => (k === 0 || k === n ? Number((k === 0) !== (out <= back)) : beat.at(from + (k / n) * time).u)).sort((a, b) => a - b);
  return { us, samples: us.map(u => { const { rig, gear, scene } = poseAt(at, u); return { rig, scene, angles: anglesOf(rig), balls: ballsOf(rig), pieces: gear.flatMap(g => placed(g).map((part, index) => ({ name: g.name, part, index }))) }; }) };
}

export function checkMove(move: Move): string[] {
  const { us, samples } = samplesOf(move), book = notebook(us);
  const broken = samples.findIndex(({ rig, pieces }) => !rig.frame.p.every(Number.isFinite) || !rig.frame.q.every(Number.isFinite) || !pieces.every(({ part }) => (part.shape === 'rod' ? [...part.from, ...part.to] : part.at).every(Number.isFinite)));
  if (broken >= 0) return [`姿勢か器具の位置が、数にならない（NaN。u=${show(us[broken]!, 2)}）`];
  samples.forEach((s, i) => { checkReach(book, s, i); checkAngles(book, s, i); });
  const held = checkHands(book, samples), fixed = steadyGrips(samples, held);
  checkFeet(book, samples);
  checkSupport(book, samples, fixed);
  samples.forEach((s, i) => { checkContact(book, s, i, held); checkBalance(book, s, i, fixed); });
  checkFlow(book, samples);
  return book.lines();
}

function checkReach(book: Notebook, { rig }: Sample, i: number): void {
  for (const side of SIDES) for (const [limb, name] of [[rig.arm[side], '手'], [rig.leg[side], '足']] as const) {
    book.note(i, side, `${name}が届かない`, limb.miss * 100, limb.miss * 100 - LIMIT.miss, 'cm', null, (w, v) => `${w.of}${name}が、行き先に ${v} 届かない`);
  }
}

function checkAngles(book: Notebook, { rig, angles }: Sample, i: number): void {
  const see = (side: SideName | 'C', ranges: readonly Range[]): void => {
    for (const [v, lo, hi, low, high] of ranges) {
      book.note(i, side, low, v, lo - v, '度', lo, (w, x) => `${w.of}${low}: ${x}`);
      book.note(i, side, high, v, v - hi, '度', hi, (w, x) => `${w.of}${high}: ${x}`);
    }
  };
  for (const side of SIDES) { see(side, armRanges(angles.arm[side], rig.arm[side].close > 0.5)); see(side, legRanges(angles.leg[side], rig.leg[side].plant !== null)); }
  see('C', trunkRanges(angles, rig));
}

// ---------- 手 ----------

interface Grip { name: string; index: number; gap: number; turn: number; ends: [number, number] }
/** いちばん近い、握る棒（1cm 以内に2本あれば、向きの合うほう） */
function nearestGrip({ rig, pieces }: Sample, side: SideName): Grip | null {
  const { grip, thumb } = rig.arm[side];
  let best: Grip | null = null;
  for (const { name, part, index } of pieces) {
    if (!part.hold || part.shape !== 'rod') continue;
    const d = sub(part.to, part.from), l = Math.hypot(...d) || 1, n = scale(d, 1 / l), t = dot(sub(grip, part.from), n), gap = dist(grip, addScaled(part.from, n, clamp(t, 0, l))) * 100;
    const turn = Math.acos(clamp(Math.abs(dot(n, thumb)), 0, 1)) / DEG, g: Grip = { name, index, gap, turn, ends: [t * 100, (l - t) * 100] };
    if (!best || (gap <= LIMIT.grip && best.gap <= LIMIT.grip ? turn < best.turn : gap < best.gap)) best = g;
  }
  return best;
}
type Held = Record<SideName, readonly (Grip | null)[]>;
/** 握っている棒を返す。一度でも握った手・ずっと棒の近く（15cm 以内）にある手は、握り続けるはずと見る */
function checkHands(book: Notebook, samples: readonly Sample[]): Held {
  const hand = (side: SideName): (Grip | null)[] => {
    const grips = samples.map(s => (s.rig.arm[side].close > 0.5 ? nearestGrip(s, side) : null)), closed = grips.filter(g => g !== null);
    if (!closed.length || !(closed.some(g => g.gap <= LIMIT.grip) || closed.every(g => g.gap <= 15))) return grips.map(() => null);
    const slide = new Map<string, [number, number][]>();
    grips.forEach((g, i) => {
      if (!g) return;
      const it = call(g.name, side), key = g.name + g.index, ends = slide.get(key) ?? slide.set(key, []).get(key)!;
      book.note(i, side, `手×${it.key}`, g.gap, g.gap - LIMIT.grip, 'cm', null, (w, v) => `${w.of}手が、${it.of(w)}の握る所から ${v} 離れる`);
      if (g.gap > LIMIT.grip) return;
      book.note(i, side, `手の向き×${it.key}`, g.turn, g.turn - LIMIT.gripTurn, '度', LIMIT.gripTurn, (w, v) => `${w.of}手の向きが、握っている${it.of(w)}の棒と ${v} ずれている`);
      // 棒の長さが変わる器具（ロープ）もあるので、両端から測って、動きの小さいほうを見る
      ends.push(g.ends);
      const moved = Math.min(...[0, 1].map(k => { const v = ends.map(e => e[k as 0 | 1]); return Math.max(...v) - Math.min(...v); }));
      book.note(i, side, `すべる×${it.key}`, moved, moved - LIMIT.gripSlide, 'cm', LIMIT.gripSlide, (w, v) => `${w.of}手が、${it.of(w)}の棒に沿って ${v} すべる`);
    });
    return grips;
  };
  const held = { L: hand('L'), R: hand('R') }, used = new Set(SIDES.flatMap(s => held[s].map(g => g?.name)));
  for (const name of new Set(samples[0]!.pieces.filter(p => p.part.hold).map(p => p.name))) if (!used.has(name)) book.say(`「${name}」の握る所を、だれも握っていない`);
  return held;
}
/** 動かない棒を握っている手（ぶら下がる・体を腕で支える） */
function steadyGrips(samples: readonly Sample[], held: Held): boolean {
  return SIDES.some(side => {
    const g = held[side][0];
    if (!g) return false;
    const ends = samples.map(s => s.pieces.find(p => p.name === g.name && p.index === g.index)?.part).map(p => (p?.shape === 'rod' ? p.from : null));
    return ends.every(p => p && dist(p, ends[0]!) < 0.01);
  });
}

// ---------- 足・体を預ける所・重心 ----------

const FLOOR_PIECE: Piece = { name: '床', index: 0, part: { shape: 'box', at: [0, -5, 0], size: [40, 10, 40], look: 'dark' } };
/** 点 p にいちばん近い、床か器具の面 */
const under = (pieces: readonly Piece[], p: Vec3): { piece: Piece; gap: number } =>
  [FLOOR_PIECE, ...pieces.filter(x => !x.part.ghost)].map(piece => ({ piece, gap: distanceTo(piece.part, p) * 100 })).reduce((a, b) => (b.gap < a.gap ? b : a));
/** 部品と一緒に動く座標で見た、点 p の位置（動く台に乗った足のずれを見る） */
const onPart = (part: Part, p: Vec3): Vec3 => (part.shape === 'box' ? qRot(qInv(part.q ?? IDENTITY), sub(p, part.at)) : sub(p, part.from));

function checkFeet(book: Notebook, samples: readonly Sample[]): void {
  for (const side of SIDES) {
    const legs = samples.map(s => s.rig.leg[side]), first = legs.find(l => l.plant);
    if (!first) continue;
    // かかとを上げ下げする種目は、動かないはずの指先だけを見る
    const points = legs.some(l => Math.abs(l.plant?.heel ?? 0) > 1) ? [['tip', 'つま先']] as const : [['tip', 'つま先'], ['heel', 'かかと']] as const;
    for (const [end, name] of points) {
      const base = under(samples[legs.indexOf(first)]!.pieces, first[end]).piece;
      let from: Vec3 | null = null;
      legs.forEach((l, i) => {
        if (!l.plant) return;
        const { pieces } = samples[i]!, { piece, gap } = under(pieces, l[end]);
        book.note(i, side, `${name}が浮く`, gap, gap - LIMIT.foot, 'cm', null, (w, v) => `${w.of}足の${name}が、${piece.name}から ${v} 浮いている`);
        book.note(i, side, `${name}が沈む`, -gap, -gap - LIMIT.foot, 'cm', null, (w, v) => `${w.of}足の${name}が、${piece.name}に ${v} めり込む`);
        const rides = l.plant.moving && base !== FLOOR_PIECE, plate = rides ? pieces.find(p => p.name === base.name && p.index === base.index) : null;
        const spot = plate ? onPart(plate.part, l[end]) : l[end], moved = dist(spot, from ??= spot) * 100;
        book.note(i, side, `${name}が動く`, moved, moved - LIMIT.foot, 'cm', null, (w, v) => `${w.of}足の${name}が、${rides ? `乗っている${base.name}の上で` : '置いた所から'} ${v} 動く${!rides && piece !== FLOOR_PIECE ? '（台ごと動く種目なら moving: true）' : ''}`);
      });
    }
  }
}

function checkSupport(book: Notebook, samples: readonly Sample[], fixed: boolean): void {
  const { scene: { touch = [] }, rig, pieces, angles } = samples[0]!;
  for (const g of new Set(touch.map(t => t.gear))) if (g !== '床' && !pieces.some(p => p.name === g)) book.say(`touch に書いた「${g}」という器具が、この動きにない（器具: ${[...new Set(pieces.map(p => p.name))].join('・') || 'なし'}）`);
  samples.forEach(({ scene, pieces: ps, balls }, i) => {
    for (const t of scene.touch ?? []) {
      const parts = t.gear === '床' ? [FLOOR_PIECE] : ps.filter(p => p.name === t.gear);
      if (!parts.length) continue;
      const limb = balls.some(b => b.ball.part === t.part && b.ball.side === 'L') && !TRUNK.has(t.part);
      for (const side of limb ? (t.side ? [t.side] : SIDES) : ['C'] as const) {
        const gap = Math.min(...balls.filter(b => b.ball.part === t.part && (side === 'C' || b.ball.side === side)).flatMap(b => parts.map(p => distanceTo(p.part, b.p) - b.r))) * 100;
        book.note(i, side, `${t.part}×${t.gear}のすき間`, gap, gap - LIMIT.touch, 'cm', LIMIT.touch, (w, v) => `${w.of}${PART_LABEL[t.part]}が、触れているはずの${t.gear}から ${v} 離れている`);
      }
    }
  });
  const named = new Set(touch.map(t => t.gear)), cushions = new Set(pieces.filter(p => p.part.look === 'pad' && !p.part.ghost).map(p => p.name));
  for (const name of cushions) if (!named.has(name)) book.say(`「${name}」に体が触れるはずなのに、touch に書かれていない`);
  if (touch.length || fixed) return;
  if (angles.trunk.lean < -30) book.say('体があおむけに倒れているのに、touch（体を支える床・ベンチなど）が書かれていない');
  else if (!rig.leg.L.plant && !rig.leg.R.plant) book.say('体を支えるものがない（足を置く・動かない棒を握る・touch を書く、のどれか）');
}

/** 体の部分の重さの割合と、重心（de Leva 1996。根もとの関節から先の関節までの割合） */
const MASS: readonly (readonly [number, JointName, JointName, number])[] = SIDES.flatMap(s => [
  [0.0271, `arm${s}`, `fore${s}`, 0.577], [0.0162, `fore${s}`, `hand${s}`, 0.457], [0.0061, `hand${s}`, `fingA${s}`, 0.8],
  [0.1416, `thigh${s}`, `shin${s}`, 0.41], [0.0433, `shin${s}`, `foot${s}`, 0.446], [0.0137, `foot${s}`, `toes${s}`, 0.4],
] as const);
/** 体の重さ（kg）と、器具の詰まりぐあい（kg/m³。45cm の重りが 20kg、手に持つ重りとバーは鉄） */
const BODY = 68, DENSITY = { steel: 7800, dark: 7800, plate: 2600, pad: 0, cable: 0 } as const;
const FREE = /バーベル|EZバー|ダンベル/;

/** 自由な重りを持って（または何も持たずに）、自分の足だけで立っているとき、重心が足の裏の上にあるか */
function checkBalance(book: Notebook, { rig, scene, pieces }: Sample, i: number, fixed: boolean): void {
  const feet = SIDES.filter(s => rig.leg[s].plant);
  if (!feet.length || fixed || scene.touch?.length || !pieces.every(p => FREE.test(p.name) || !p.part.hold && p.part.look !== 'cable')) return;
  if (SIDES.some(s => under(pieces, rig.arm[s].grip).gap < 3 && rig.arm[s].close < 0.5)) return; // 手もついている
  let mass = 0.504, sum = add(scale(rig.at('spine2', [0, 1.17, 0.005]), 0.4346), scale(rig.at('head', [0, 1.6, 0.012]), 0.0694));
  for (const [m, a, b, t] of MASS) { mass += m; sum = addScaled(sum, lerp(rig.pos(a), rig.pos(b), t), m); }
  for (const { name, part } of pieces) if (FREE.test(name) && part.shape === 'rod') {
    const m = (Math.PI * part.r ** 2 * dist(part.from, part.to) * DENSITY[part.look]) / BODY;
    mass += m; sum = addScaled(sum, lerp(part.from, part.to, 0.5), m);
  }
  const [x, , z] = scale(sum, 1 / mass), across = norm(sub(rig.pos('thighL'), rig.pos('thighR'))), front = norm(cross([across[0], 0, across[2]], [0, 1, 0]));
  // 足の裏の四隅。かかとを上げていれば、指の付け根から先
  const ground = feet.flatMap(s => { const l = rig.leg[s], back = (l.plant!.heel ?? 0) > 5 ? rig.pos(`toes${s}`) : l.heel, side = scale(norm(cross([0, 1, 0], sub(l.tip, back))), 0.04); return [back, l.tip].flatMap(p => [add(p, side), sub(p, side)]); });
  // どの方向に見ても、足の裏のいちばん外より内にあれば、乗っている
  let out = -Infinity, way = 0;
  for (let k = 0; k < 48; k++) { const a = (k * Math.PI) / 24, d = (p: Vec3): number => p[0] * Math.sin(a) + p[2] * Math.cos(a), o = d([x, 0, z]) - Math.max(...ground.map(d)); if (o > out) { out = o; way = a; } }
  const f = front[0] * Math.sin(way) + front[2] * Math.cos(way), l = front[2] * Math.sin(way) - front[0] * Math.cos(way), to = Math.abs(f) > Math.abs(l) ? (f > 0 ? '前' : '後ろ') : l > 0 ? '左' : '右';
  book.note(i, 'C', `重心${to}`, out * 100, out * 100 - LIMIT.balance, 'cm', null, (_, v) => `重心が、足の裏から${to}へ ${v} 外れている（立っていられない）`);
}

// ---------- めり込み ----------

const TRUNK: ReadonlySet<BodyPart> = new Set(['head', 'neck', 'back', 'waist', 'hips']), SOFT: ReadonlySet<BodyPart> = new Set(['back', 'waist', 'hips', 'upperArm', 'thigh']);
const LIMB: Readonly<Partial<Record<BodyPart, string>>> = { upperArm: '腕', foreArm: '腕', hand: '腕', thigh: '脚', knee: '脚', shin: '脚', foot: '脚' };
/** 肩・股の付け根に近い球。となりの部位といつも重なっているので、体どうしでは見ない。上腕の付け根は「肩」と呼ぶ */
const isRoot = (b: Ball): boolean => (b.part === 'upperArm' && b.rest[1] > 1.255) || (b.part === 'thigh' && b.rest[1] > 0.7);
const labelOf = (b: Ball): string => (b.part === 'upperArm' && isRoot(b) ? '肩' : PART_LABEL[b.part]);
const gearLabel = ({ name, part }: Piece): string => name + (part.look === 'plate' ? 'の重り' : part.look === 'pad' && !name.includes('パッド') ? 'のクッション' : '');
/** 部品をすっぽり包む球（遠いものを、先に除くため） */
const bound = (p: Part): { c: Vec3; r: number } => (p.shape === 'rod' ? { c: lerp(p.from, p.to, 0.5), r: dist(p.from, p.to) / 2 + p.r } : { c: p.at, r: Math.hypot(...p.size) / 2 });

function checkContact(book: Notebook, { rig, scene, pieces, balls }: Sample, i: number, held: Held): void {
  const rests = new Set((scene.touch ?? []).map(t => t.gear)), touches = new Set((scene.touch ?? []).map(t => t.part + t.gear));
  for (const piece of [FLOOR_PIECE, ...pieces]) {
    const { name, part } = piece, { c, r: far } = bound(part), label = gearLabel(piece);
    if (part.ghost || part.look === 'cable') continue;
    for (const { ball, p, r } of balls) {
      if (piece === FLOOR_PIECE ? p[1] > r : dist(p, c) > far + r) continue;
      if (ball.part === 'hand' && held[ball.side as SideName][i]?.name === name) continue;
      if (ball.part === 'foot' && rig.leg[ball.side as SideName].plant) continue; // 置いた足は checkFeet
      const deep = (r - distanceTo(part, p)) * 100, resting = part.look === 'pad' && rests.has(name) && (TRUNK.has(ball.part) || isRoot(ball) || ball.part === 'thigh' || touches.has(ball.part + name));
      if (deep <= 0) continue;
      const who = labelOf(ball), limit = resting ? LIMIT.pad : SOFT.has(ball.part) ? LIMIT.soft : LIMIT.hard;
      // 胴と、左右の手に持つ器具は、器具の側で言う（「お尻が、左右のダンベルに」）
      const trunk = TRUNK.has(ball.part), side = trunk ? splitSide(name)[0] ?? 'C' : ball.side, it = call(label, side);
      book.note(i, side, `${who}×${it.key}`, deep, deep - limit, 'cm', null, (w, v) => (trunk ? `${who}が、${side === 'C' ? label : w.of + splitSide(label)[1]}に ${v} めり込む` : `${w.of}${who}が、${it.of(w)}に ${v} めり込む`));
    }
    if (piece === FLOOR_PIECE) continue;
    const low = part.shape === 'rod' ? Math.min(part.from[1], part.to[1]) - part.r * Math.sqrt(Math.max(0, 1 - norm(sub(part.to, part.from))[1] ** 2))
      : part.at[1] - [0, 1, 2].reduce((s, k) => s + (Math.abs(qRot(part.q ?? IDENTITY, [Number(k === 0), Number(k === 1), Number(k === 2)])[1]) * part.size[k as 0 | 1 | 2]) / 2, 0);
    book.note(i, 'C', `${label}×床`, -low * 100, -low * 100 - LIMIT.floor, 'cm', null, (_, v) => `${label}が、床に ${v} めり込む`);
  }
  for (const [m, n, limit] of PAIRS) {
    const a = balls[m]!, b = balls[n]!, x = a.p[0] - b.p[0], y = a.p[1] - b.p[1], z = a.p[2] - b.p[2], reach = a.r + b.r - limit / 100;
    if (reach <= 0 || x * x + y * y + z * z >= reach * reach) continue;
    const deep = (a.r + b.r - Math.sqrt(x * x + y * y + z * z)) * 100, one = PART_LABEL[a.ball.part], two = PART_LABEL[b.ball.part], same = a.ball.side === b.ball.side, limb = LIMB[b.ball.part];
    book.note(i, a.ball.side, `${one}×${two}${limb ? same : ''}`, deep, deep - limit, 'cm', null, (w, v) => `${w.of}${one}が、${limb ? (same ? w.same : w.other) : ''}${two}に ${v} めり込む`);
  }
}
/** 体どうしで見る球の組と、限り（cm）: 腕と、ほかの所。脚と、反対の脚・胴 */
const PAIRS: readonly (readonly [number, number, number])[] = BALLS.flatMap((a, i) => BALLS.flatMap((b, j) => {
  const la = LIMB[a.part], lb = LIMB[b.part];
  if (!la || isRoot(a) || isRoot(b) || la === lb && (a.side === b.side || a.side === 'R') || la === '脚' && (lb === '腕' || b.part === 'hips')) return [];
  return [[i, j, la === '脚' && !lb ? LIMIT.lap : a.part === 'upperArm' && !lb ? LIMIT.armpit : LIMIT.self] as const];
}));

// ---------- 飛ばない・裏返らない ----------

const JOINT_LABEL: readonly (readonly [RegExp, string])[] = [
  [/^(pelvis|spine1)/, '腰'], [/^(spine2|chest)/, '胸'], [/^(neck|head)/, '頭'], [/^(clav|sh|arm)[LR]/, '肩'], [/^(elb|fore)/, '肘'], [/^(twist|hand|fing|thumb)/, '手'],
  [/^(hipj|thigh)/, '股関節'], [/^(kne|shin)/, '膝'], [/^(foot|toes)/, '足'],
];
/** 飛ぶときは、つながった関節がまとめて動く。1つの腕・脚・胴の中では、いちばん大きいものだけを言う */
const FLOW = JOINTS.map(j => ({ j, label: JOINT_LABEL.find(([re]) => re.test(j))![1], side: (/[LR]$/.exec(j)?.[0] ?? 'C') as SideName | 'C', group: /^(clav|sh|arm|elb|fore|twist|hand|fing|thumb)/.test(j) ? '腕' : /^(pelvis|spine|chest|neck|head)/.test(j) ? '胴' : '脚' }));

function checkFlow(book: Notebook, samples: readonly Sample[]): void {
  const n = samples.length, at = (i: number): Sample => samples[clamp(i, 0, n - 1)]!;
  const worst = new Map<string, { i: number; side: SideName | 'C'; text: string; value: number; over: number; unit: 'cm' | '度' }>();
  for (let i = 0; i < n; i++) for (const { j, label, side, group } of FLOW) {
    const [a, b, c] = [at(i - 1).rig, at(i).rig, at(i + 1).rig], [pa, pb, pc] = [a.pos(j), b.pos(j), c.pos(j)];
    const [qa, qb, qc] = [a.rot(j), b.rot(j), c.rot(j)], turn = qMul(qInv(qb), qc);
    const far = dist(pb, pc) * 100, bent = dist(sub(pc, pb), sub(pb, pa)) * 100, spin = qAngle(qb, qc), twitch = qAngle(turn, qMul(qInv(qa), qb));
    for (const [value, limit, unit, text] of [
      [far, LIMIT.step, 'cm', `${label}が飛ぶ: 1/60秒で`], [spin, LIMIT.spin, '度', `${label}が急に回る（向きが裏返る）: 1/60秒で`],
      [bent, LIMIT.jerk, 'cm', `${label}の動きが、急に変わる（カクッとする）: 1/60秒で、なめらかな動きから`], [twitch, LIMIT.twitch, '度', `${label}の回り方が、急に変わる（カクッとする）: 1/60秒で、なめらかな動きから`],
    ] as const) {
      const over = value / limit, old = worst.get(group + side);
      if (over > 1 && !(old && old.over >= over)) worst.set(group + side, { i, side, text, value, over, unit });
    }
  }
  for (const { i, side, text, value, over, unit } of worst.values()) book.note(i, side, text, value, over, unit, null, (w, v) => `${w.of}${text} ${v}`);
}
