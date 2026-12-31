// 動きの確かめ（three を読まない）。checkMove(動き) が、おかしい所を日本語の文で返す。なければ空。
// 体は shape.ts の球、器具は gear.ts の棒と箱で見る。使い方と、文の意味は README.md
import { anglesOf } from './angles.ts';
import type { Angles, ArmAngles, LegAngles } from './angles.ts';
import { distanceTo, placed } from './gear.ts';
import type { Part, Rod } from './gear.ts';
import { add, addScaled, anyAcross, clamp, cross, dist, dot, lerp, norm, qAngle, qInv, qMul, qRot, scale, sub, DEG, IDENTITY } from './math.ts';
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
  /** 握りの中心と棒のずれ・手の向きと棒の向きのずれ・棒に沿ったすべり・棒の端からのはみ出し */
  grip: 1, gripTurn: 20, gripSlide: 2, gripOver: 1.5,
  /** 床や台に置いた足の、浮き沈みと動き */
  foot: 0.5,
  /** touch に書いた所のすき間。皮ふで 2cm くらい（平らな所では、球のほうが 0.5cm ほど小さい） */
  touch: 2.5,
  /**
   * 器具が体に入る深さ。球の体と皮ふのずれが 1cm くらいあるので、触れただけで出ない値にする。soft は、押されるとへこむ肉の厚い所。
   * pad は、体を預けたクッション。皮ふで 3cm（厚み 7cm の半分弱）まで。曲げた腰のまわりでは、球が 1cm ほど深く出る
   */
  hard: 1.5, soft: 2, pad: 4,
  /** 体どうし。太ももと胴（lap）は深く曲げると、上腕と胴（armpit）は腕を下ろすと、本物でも押し合ってつぶれる */
  self: 2, lap: 3.5, armpit: 3.5,
  /** 器具が床に入る深さ・手に持った器具が、ほかの器具に入る深さ */
  floor: 0.5, gear: 1,
  /** ケーブルの端と、いちばん近い器具のすき間 */
  cable: 2,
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
    // 伸びきる手前で止める。MAX_STRETCH（約7度）より伸びるのは、角度で決める書き方のときだけ。
    // 標準 屈曲 145（AAOS 150）。深く曲げると、骨の線で測った角度は、この値より 5 小さい
    [a.elbow, 6, 155, a.elbow < 0 ? '肘が逆に曲がっている' : '肘が伸びきっている', '肘の曲げすぎ'],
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
    // 標準 屈曲 130（AAOS 135）、正座に近い形や深いスクワットでは 150 くらい
    [l.knee, 6, 150, l.knee < 0 ? '膝が逆に曲がっている' : '膝が伸びきっている', '膝の曲げすぎ'],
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
interface Trouble { key: string; group: string; side: SideName | 'C'; say: Say; unit: string; limit: string; hits: Map<number, { value: number; over: number }> }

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
  const worstOf = (t: Trouble): { value: number; over: number; at: number } => {
    const [at, hit] = [...t.hits].reduce((a, b) => (b[1].over > a[1].over + 1e-6 ? b : a));
    return { ...hit, at };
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
    /** us[i] で、value が限りを over だけこえている（over ≤ 0 なら、何もしない）。group を書くと、その中でいちばん大きいものだけを言う */
    note(i: number, side: SideName | 'C', key: string, value: number, over: number, unit: 'cm' | '度', limit: number | null, say: Say, group = key): void {
      if (!(over > 0)) return;
      let t = troubles.get(key + side);
      if (!t) troubles.set(key + side, t = { key, group, side, say, unit, limit: limit === null ? '' : `${show(limit, unit === 'cm' ? 1 : 0)}${unit}`, hits: new Map() });
      const old = t.hits.get(i);
      if (!old || over > old.over) t.hits.set(i, { value, over });
    },
    say(text: string): void { once.add(text); },
    lines(): string[] {
      const out: string[] = [], all = [...troubles.values()], top = (t: Trouble): boolean => all.every(o => o === t || o.group !== t.group || o.side !== t.side || worstOf(o).over < worstOf(t).over || (worstOf(o).over === worstOf(t).over && all.indexOf(o) > all.indexOf(t)));
      for (const t of all.filter(top)) {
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
  const held = checkHands(book, samples);
  checkFeet(book, samples);
  const standing = checkSupport(book, samples, hangs(samples, held));
  samples.forEach((s, i) => { checkContact(book, s, i, held); if (standing) checkBalance(book, s, i, held); });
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
      const sign = lo < 0 ? -1 : 1; // 向きは言葉で言うので、数は大きさだけにする
      book.note(i, side, low, sign * v, lo - v, '度', sign * lo, (w, x) => `${w.of}${low}: ${x}`);
      book.note(i, side, high, v, v - hi, '度', hi, (w, x) => `${w.of}${high}: ${x}`);
    }
  };
  for (const side of SIDES) { see(side, armRanges(angles.arm[side], rig.arm[side].close > 0.5)); see(side, legRanges(angles.leg[side], rig.leg[side].plant !== null)); }
  see('C', trunkRanges(angles, rig));
}

// ---------- 手 ----------

/** gap = 棒までのすき間、turn = 棒との向きのずれ、over = 手の幅が棒の端から出た長さ（cm・度）、ends = 握りの中心から棒の両端まで */
interface Grip { name: string; index: number; gap: number; turn: number; over: number; ends: [number, number] }
/** 棒の軸に沿った、点 p の位置 t と、軸までのすき間 */
function onRod({ from, to }: Rod, p: Vec3): { n: Vec3; l: number; t: number; gap: number } {
  const l = dist(from, to) || 1, n = scale(sub(to, from), 1 / l), t = dot(sub(p, from), n);
  return { n, l, t, gap: dist(p, addScaled(from, n, clamp(t, 0, l))) * 100 };
}
/** いちばん近い、握る棒（1cm 以内に2本あれば、向きの合うほう） */
function nearestGrip({ rig, pieces }: Sample, side: SideName): Grip | null {
  const { grip, thumb } = rig.arm[side], rods = pieces.flatMap(({ name, part, index }) => (part.hold && part.shape === 'rod' ? [{ name, part, index }] : []));
  let best: Grip | null = null;
  for (const { name, part, index } of rods) {
    const { n, l, t, gap } = onRod(part, grip), turn = Math.acos(clamp(Math.abs(dot(n, thumb)), 0, 1)) / DEG;
    if (!best || (gap <= LIMIT.grip && best.gap <= LIMIT.grip ? turn < best.turn : gap < best.gap)) best = { name, index, gap, turn, over: 0, ends: [t * 100, (l - t) * 100] };
  }
  // 手の幅（真ん中から左右へ 4cm）が、曲がった棒の続きも入れて、棒の上にあるか
  if (best) best.over = Math.max(...[-0.04, 0.04].map(x => Math.min(...rods.filter(r => r.name === best!.name).map(r => onRod(r.part, addScaled(grip, thumb, x)).gap))));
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
      if (g.turn <= LIMIT.gripTurn) book.note(i, side, `はみ出す×${it.key}`, g.over, g.over - LIMIT.gripOver, 'cm', LIMIT.gripOver, (w, v) => `${w.of}手が、${it.of(w)}の棒の端から ${v} はみ出す`);
      // 棒の長さが変わる器具（ロープ）もあるので、両端から測って、動きの小さいほうを見る
      ends.push(g.ends);
      const moved = Math.min(...[0, 1].map(k => { const v = ends.map(e => e[k as 0 | 1]); return Math.max(...v) - Math.min(...v); }));
      book.note(i, side, `すべる×${it.key}`, moved, moved - LIMIT.gripSlide, 'cm', LIMIT.gripSlide, (w, v) => `${w.of}手が、${it.of(w)}の棒に沿って ${v} すべる`);
    });
    return grips;
  };
  const held = { L: hand('L'), R: hand('R') }, used = new Set(SIDES.flatMap(s => held[s].map(g => g?.name)));
  for (const s of SIDES) { const other = held[s === 'L' ? 'R' : 'L'][0]?.name; if (other && BOTH_HANDS.test(other) && !held[s].some(Boolean)) book.say(`${WHO[s].of}手が、「${other}」を握っていない`); }
  for (const name of new Set(samples[0]!.pieces.filter(p => p.part.hold).map(p => p.name))) if (!used.has(name) && !samples.some(s => SIDES.some(k => s.rig.arm[k].miss * 100 > LIMIT.miss))) book.say(`「${name}」の握る所を、だれも握っていない`);
  return held;
}
/** 自由な重り（体が重さを支える）・両手で握るもの */
const FREE = /バーベル|EZバー|ダンベル/, BOTH_HANDS = /バー|ロープ|ローラー/;
/** 動かない棒を握って、体を支えているか（ぶら下がる・腕で支える） */
function hangs(samples: readonly Sample[], held: Held): boolean {
  return SIDES.some(side => {
    const g = held[side][0];
    if (!g || FREE.test(g.name)) return false;
    const ends = samples.map(s => s.pieces.find(p => p.name === g.name && p.index === g.index)?.part).map(p => (p?.shape === 'rod' ? p.from : null));
    return ends.every(p => p && dist(p, ends[0]!) < 0.01);
  });
}

// ---------- 足・体を預ける所・重心 ----------

const FLOOR_PIECE: Piece = { name: '床', index: 0, part: { shape: 'box', at: [0, -5, 0], size: [40, 10, 40], look: 'dark' } };
/** 点 p にいちばん近い、床か器具の面 */
const under = (pieces: readonly Piece[], p: Vec3): { piece: Piece; gap: number } =>
  [FLOOR_PIECE, ...pieces.filter(x => !x.part.ghost)].map(piece => ({ piece, gap: distanceTo(piece.part, p) * 100 })).reduce((a, b) => (b.gap < a.gap ? b : a));
/** 物に入った点 p が、dir の方へ外に出るまでの長さ（cm）。いちばん近い面までだと、薄い板では、厚みの半分までしか出ない */
function wayOut(pieces: readonly Piece[], p: Vec3, dir: Vec3): number {
  let d = 0;
  for (let k = 0; k < 4; k++) { // 台の上のゴムなど、重なった部品も続けて抜ける
    const o = addScaled(p, dir, d), { piece: { part }, gap } = under(pieces, o);
    if (gap > -0.01) break;
    const q = part.shape === 'box' ? qInv(part.q ?? IDENTITY) : IDENTITY, n = qRot(q, dir), at = part.shape === 'box' ? qRot(q, sub(o, part.at)) : o;
    d += part.shape === 'box' ? Math.min(...([0, 1, 2] as const).filter(i => Math.abs(n[i]) > 1e-6).map(i => ((Math.sign(n[i]) * part.size[i]) / 2 - at[i]) / n[i])) : -gap / 100;
  }
  return d * 100;
}
/** 足の裏で立っているか。甲を下にして台に乗せた足（ブルガリアンスクワットの後ろの足）は、裏が宙を向くので、touch と、体のめり込みで見る */
function soleDown({ rig, pieces }: Sample, side: SideName): boolean {
  const { plant, heel, tip } = rig.leg[side], mid = lerp(heel, tip, 0.5);
  return !!plant && under(pieces, addScaled(mid, norm(plant.up ?? [0, 1, 0]), 0.06)).gap > under(pieces, mid).gap - 3;
}
/** 足の裏が乗っている物の名前（checkFeet で見るので、ほかの確かめからは除く） */
const underFoot = (s: Sample, side: SideName): string[] => { const { heel, tip } = s.rig.leg[side]; return soleDown(s, side) ? ['床', ...[heel, tip].map(p => under(s.pieces, p).piece.name)] : []; };
/** 部品と一緒に動く座標で見た、点 p の位置（動く台に乗った足のずれを見る） */
const onPart = (part: Part, p: Vec3): Vec3 => (part.shape === 'box' ? qRot(qInv(part.q ?? IDENTITY), sub(p, part.at)) : sub(p, part.from));

function checkFeet(book: Notebook, samples: readonly Sample[]): void {
  for (const side of SIDES) {
    const legs = samples.map(s => s.rig.leg[side]), first = legs.findIndex(l => l.plant);
    if (first < 0) continue;
    // かかとを上げ下げする種目は、動かないはずの指先だけを見る
    const ends = legs.some(l => Math.abs(l.plant?.heel ?? 0) > 1) ? ['tip'] as const : ['tip', 'heel'] as const, start = new Map<string, Vec3>();
    legs.forEach((l, i) => {
      if (!l.plant || !soleDown(samples[i]!, side)) return;
      const { pieces } = samples[i]!, bad = { float: [] as [string, number, string][], sink: [] as [string, number, string][], move: [] as [string, number, string][] };
      for (const end of ends) {
        const name = end === 'tip' ? 'つま先' : 'かかと', up = norm(l.plant.up ?? [0, 1, 0]), base = under(samples[first]!.pieces, legs[first]![end]).piece, { piece, gap } = under(pieces, l[end]);
        if (gap > LIMIT.foot) bad.float.push([name, gap, piece.name]);
        else if (-gap > LIMIT.foot) bad.sink.push([name, wayOut(pieces, l[end], up), piece.name]);
        else {
          const plate = l.plant!.moving && base !== FLOOR_PIECE ? pieces.find(p => p.name === base.name && p.index === base.index) : undefined;
          const spot = plate ? onPart(plate.part, l[end]) : l[end], moved = dist(spot, start.get(end) ?? spot) * 100;
          if (!start.has(end)) start.set(end, spot);
          if (moved > LIMIT.foot) bad.move.push([name, moved, plate ? `乗っている${base.name}の上で` : piece === FLOOR_PIECE ? '置いた所から' : `置いた所から（${piece.name}と一緒に動く種目なら、moving: true）`]);
        }
      }
      for (const [kind, list] of Object.entries(bad)) if (list.length) {
        // つま先とかかとの両方なら「足」とだけ言う
        const [name, value, what] = list.reduce((p, q) => (q[1] > p[1] ? q : p)), where = list.length > 1 ? '' : `の${name}`;
        book.note(i, side, `足${kind}${where}`, value, value - LIMIT.foot, 'cm', null, (w, v) => `${w.of}足${where}が、${kind === 'float' ? `${what}から ${v} 浮いている` : kind === 'sink' ? `${what}に ${v} めり込む` : `${what} ${v} 動く`}`, `足${kind}`);
      }
    });
  }
}

/** 上を向いた板（座面・平らなベンチ） */
function facesUp({ part }: Piece): boolean {
  if (part.shape !== 'box') return false;
  const thin = part.size.indexOf(Math.min(...part.size));
  return Math.abs(qRot(part.q ?? IDENTITY, [Number(thin === 0), Number(thin === 1), Number(thin === 2)])[1]) > 0.7;
}
/** 触れているはずの所。自分の足だけで立つ種目なら true を返す（重心を見る） */
function checkSupport(book: Notebook, samples: readonly Sample[], hanging: boolean): boolean {
  const { scene: { touch = [] }, rig, pieces, angles } = samples[0]!;
  for (const g of new Set(touch.map(t => t.gear))) if (g !== '床' && !pieces.some(p => p.name === g)) book.say(`touch に書いた「${g}」という器具が、この動きにない（器具: ${[...new Set(pieces.map(p => p.name))].join('・') || 'なし'}）`);
  samples.forEach(({ scene, pieces: ps, balls }, i) => {
    for (const t of scene.touch ?? []) {
      const named = t.gear === '床' ? [FLOOR_PIECE] : ps.filter(p => p.name === t.gear), seats = t.part === 'hips' ? named.filter(facesUp) : [];
      if (!named.length) continue;
      const parts = seats.length ? seats : named; // お尻は、背もたれではなく、座面に乗っているか
      const limb = balls.some(b => b.ball.part === t.part && b.ball.side === 'L') && !TRUNK.has(t.part);
      for (const side of limb ? (t.side ? [t.side] : SIDES) : ['C'] as const) {
        const gap = Math.min(...balls.filter(b => b.ball.part === t.part && (side === 'C' || b.ball.side === side)).flatMap(b => parts.map(p => distanceTo(p.part, b.p) - b.r))) * 100;
        book.note(i, side, `${t.part}×${t.gear}のすき間`, gap, gap - LIMIT.touch, 'cm', LIMIT.touch, (w, v) => `${w.of}${PART_LABEL[t.part]}が、触れているはずの${t.gear}から ${v} 離れている`);
      }
    }
  });
  const named = new Set([...touch.map(t => t.gear), ...SIDES.flatMap(s => underFoot(samples[0]!, s))]), grips = new Set(pieces.filter(p => p.part.hold).map(p => p.name)), cushions = new Set(pieces.filter(p => p.part.look === 'pad' && !p.part.ghost && !grips.has(p.name)).map(p => p.name));
  for (const name of cushions) if (!named.has(name)) book.say(`「${name}」に体が触れるはずなのに、touch に書かれていない`);
  if (touch.some(t => !FREE.test(t.gear)) || [...cushions].some(name => !named.has(name)) || hanging) return false; // 担いだバーに触れているだけなら、足で立っている
  const lying = angles.trunk.lean < -30, feet = SIDES.some(s => rig.leg[s].plant), leaning = SIDES.some(s => rig.arm[s].close < 0.5 && under(pieces, rig.arm[s].grip).gap < 3);
  if (lying) book.say('体があおむけに倒れているのに、touch（体を支える床・ベンチなど）が書かれていない');
  else if (!feet) book.say('体を支えるものがない（足を置く・動かない棒を握る・touch を書く、のどれか）');
  return !lying && feet && !leaning && pieces.every(p => FREE.test(p.name) || (!p.part.hold && p.part.look !== 'cable'));
}

/** 体の部分の重さの割合と、重心（de Leva 1996。根もとの関節から先の関節までの割合） */
const MASS: readonly (readonly [number, JointName, JointName, number])[] = SIDES.flatMap(s => [
  [0.0271, `arm${s}`, `fore${s}`, 0.577], [0.0162, `fore${s}`, `hand${s}`, 0.457], [0.0061, `hand${s}`, `fingA${s}`, 0.8],
  [0.1416, `thigh${s}`, `shin${s}`, 0.41], [0.0433, `shin${s}`, `foot${s}`, 0.446], [0.0137, `foot${s}`, `toes${s}`, 0.4],
] as const);
/** 体の重さ（kg）と、器具の詰まりぐあい（kg/m³。45cm の重りが 20kg、手に持つ重りとバーは鉄） */
const BODY = 68, DENSITY = { steel: 7800, dark: 7800, plate: 2600, pad: 0, cable: 0 } as const;

/** 自由な重りを持って（または何も持たずに）立っているとき、重心が足の裏の上にあるか */
function checkBalance(book: Notebook, { rig, pieces }: Sample, i: number, held: Held): void {
  const feet = SIDES.filter(s => rig.leg[s].plant);
  if (!feet.length) return;
  let mass = 0.504, sum = add(scale(rig.at('spine2', [0, 1.17, 0.005]), 0.4346), scale(rig.at('head', [0, 1.6, 0.012]), 0.0694));
  for (const [m, a, b, t] of MASS) { mass += m; sum = addScaled(sum, lerp(rig.pos(a), rig.pos(b), t), m); }
  let load = 0;
  for (const { name, part } of pieces) if (FREE.test(name) && part.shape === 'rod' && SIDES.some(s => held[s][i]?.name === name)) {
    const m = Math.PI * part.r ** 2 * dist(part.from, part.to) * DENSITY[part.look];
    load += m; mass += m / BODY; sum = addScaled(sum, lerp(part.from, part.to, 0.5), m / BODY);
  }
  const [x, , z] = scale(sum, 1 / mass), across = norm(sub(rig.pos('thighL'), rig.pos('thighR'))), front = norm(cross([across[0], 0, across[2]], [0, 1, 0]));
  // 足の裏の四隅。かかとを上げるにつれて、後ろの端は、指の付け根のふくらみへ移る
  const ground = feet.flatMap(s => { const l = rig.leg[s], back = lerp(l.heel, lerp(rig.pos(`toes${s}`), l.heel, 0.12), clamp((l.plant!.heel ?? 0) / 15, 0, 1)), side = scale(norm(cross([0, 1, 0], sub(l.tip, back))), 0.04); return [back, l.tip].flatMap(p => [add(p, side), sub(p, side)]); });
  // どの方向に見ても、足の裏のいちばん外より内にあれば、乗っている
  let out = -Infinity, way = 0;
  for (let k = 0; k < 48; k++) { const a = (k * Math.PI) / 24, d = (p: Vec3): number => p[0] * Math.sin(a) + p[2] * Math.cos(a), o = d([x, 0, z]) - Math.max(...ground.map(d)); if (o > out) { out = o; way = a; } }
  const f = front[0] * Math.sin(way) + front[2] * Math.cos(way), l = front[2] * Math.sin(way) - front[0] * Math.cos(way), to = Math.abs(f) > Math.abs(l) ? (f > 0 ? '前' : '後ろ') : l > 0 ? '左' : '右';
  book.note(i, 'C', `重心${to}`, out * 100, out * 100 - LIMIT.balance, 'cm', null, (_, v) => `重心が、足の裏から${to}へ ${v} 外れていて、立っていられない${load ? `（器具は ${Math.round(load / 5) * 5}kg として）` : ''}`);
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

/** 棒の中を見る点と、そのまわりの太さ。長い棒は軸の上を 3cm ごと、円板は両面の真ん中とふち */
function probes({ from, to, r }: Rod): [Vec3, number][] {
  const l = dist(from, to), n = norm(sub(to, from));
  if (l > 2 * r) { const k = Math.ceil((l - 2 * r) / 0.03); return Array.from({ length: k + 1 }, (_, i) => [addScaled(from, n, r + ((l - 2 * r) * i) / k), r]); }
  const u = anyAcross(n), v = cross(n, u);
  return [from, to].flatMap(p => [[p, 0] as [Vec3, number], ...Array.from({ length: 12 }, (_, i): [Vec3, number] => [add(p, add(scale(u, r * Math.cos(i * 30 * DEG)), scale(v, r * Math.sin(i * 30 * DEG)))), 0])]);
}

function checkContact(book: Notebook, sample: Sample, i: number, held: Held): void {
  const { scene, pieces, balls } = sample, stands = { L: underFoot(sample, 'L'), R: underFoot(sample, 'R') };
  const rests = new Set((scene.touch ?? []).map(t => t.gear)), touches = new Set((scene.touch ?? []).map(t => t.part + t.gear));
  for (const piece of [FLOOR_PIECE, ...pieces]) {
    const { name, part } = piece, { c, r: far } = bound(part), label = gearLabel(piece);
    if (part.ghost && part.look !== 'cable') continue;
    if (part.look === 'cable' && part.shape === 'rod') for (const end of [part.from, part.to]) {
      const gap = Math.min(...pieces.filter(p => p !== piece).map(p => distanceTo(p.part, end))) * 100;
      book.note(i, 'C', `${name}の端`, gap, gap - LIMIT.cable, 'cm', null, (_, v) => `${name}の端が、どこにもつながっていない（いちばん近い器具まで ${v}）`);
    }
    for (const { ball, p, r } of balls) {
      if (piece === FLOOR_PIECE ? p[1] > r : dist(p, c) > far + r) continue;
      if (ball.part === 'hand' && held[ball.side as SideName][i]?.name === name) continue;
      if (ball.part === 'foot' && stands[ball.side as SideName].includes(name)) continue;
      const deep = (r - distanceTo(part, p)) * 100, resting = part.look === 'pad' && rests.has(name) && (TRUNK.has(ball.part) || isRoot(ball) || ball.part === 'thigh' || ball.part === 'knee' || touches.has(ball.part + name));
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
  // 手に持った器具（棒と円板だけ）と、ほかの器具
  const mine = new Set(SIDES.map(s => held[s][i]?.name));
  for (const a of pieces) if (mine.has(a.name) && !a.part.ghost && a.part.shape === 'rod') {
    const { c, r: far } = bound(a.part), points = probes(a.part);
    for (const b of pieces) {
      if (b.name === a.name || b.part.ghost || b.part.look === 'cable') continue;
      const other = bound(b.part);
      if (dist(c, other.c) > far + other.r) continue;
      const deep = Math.max(...points.map(([p, r]) => r - distanceTo(b.part, p))) * 100, [one, two] = [gearLabel(a), gearLabel(b)];
      if (!mine.has(b.name) || a.name < b.name) book.note(i, 'C', `${one}×${two}`, deep, deep - LIMIT.gear, 'cm', null, (_, v) => `${one}が、${two}に ${v} めり込む`, `${a.name}×${b.name}`);
    }
  }
  balls.forEach(({ p, r }, k) => SPOTS.set([p[0], p[1], p[2], r], k * 4));
  for (let k = 0; k < PAIRS.length; k += 3) {
    const m = PAIRS[k]! * 4, n = PAIRS[k + 1]! * 4, x = SPOTS[m]! - SPOTS[n]!, y = SPOTS[m + 1]! - SPOTS[n + 1]!, z = SPOTS[m + 2]! - SPOTS[n + 2]!, r = SPOTS[m + 3]! + SPOTS[n + 3]!, reach = r - PAIRS[k + 2]! / 100;
    if (reach <= 0 || x * x + y * y + z * z >= reach * reach) continue;
    const a = BALLS[m / 4]!, b = BALLS[n / 4]!, deep = (r - Math.sqrt(x * x + y * y + z * z)) * 100, one = PART_LABEL[a.part], two = PART_LABEL[b.part], same = a.side === b.side, limb = LIMB[b.part];
    book.note(i, a.side, `${one}×${two}${limb ? same : ''}`, deep, deep - PAIRS[k + 2]!, 'cm', null, (w, v) => `${w.of}${one}が、${limb ? (same ? w.same : w.other) : ''}${two}に ${v} めり込む`, `${LIMB[a.part]}×${limb ? limb + same : '胴'}`);
  }
}
/** 体どうしで見る球の組と、限り（cm）: 腕と、ほかの所。脚と、反対の脚・胴。3万組あるので、[番号, 番号, 限り] を並べた数の配列にする */
const PAIRS = Float64Array.from(BALLS.flatMap((a, i) => BALLS.flatMap((b, j) => {
  const la = LIMB[a.part], lb = LIMB[b.part];
  if (!la || isRoot(a) || isRoot(b) || la === lb && (a.side === b.side || a.side === 'R') || la === '脚' && (lb === '腕' || b.part === 'hips')) return [];
  return [i, j, la === '脚' && !lb ? LIMIT.lap : a.part === 'upperArm' && !lb ? LIMIT.armpit : LIMIT.self];
})));
/** いまの球の、位置と半径（計算の間だけ使う） */
const SPOTS = new Float64Array(BALLS.length * 4);

// ---------- 飛ばない・裏返らない ----------

const JOINT_LABEL: readonly (readonly [RegExp, string])[] = [
  [/^(pelvis|spine1)/, '腰'], [/^(spine2|chest)/, '胸'], [/^(neck|head)/, '頭'], [/^(clav|sh|arm)[LR]/, '肩'], [/^(elb|fore)/, '肘'], [/^(twist|hand|fing|thumb)/, '手'],
  [/^(hipj|thigh)/, '股関節'], [/^(kne|shin)/, '膝'], [/^(foot|toes)/, '足'],
];
/** 飛ぶときは、つながった関節がまとめて動く。1つの腕・脚・胴の中では、いちばん大きいものだけを言う */
const FLOW = JOINTS.map(j => ({ j, label: JOINT_LABEL.find(([re]) => re.test(j))![1], side: (/[LR]$/.exec(j)?.[0] ?? 'C') as SideName | 'C', group: /^(clav|sh|arm|elb|fore|twist|hand|fing|thumb)/.test(j) ? '腕' : /^(pelvis|spine|chest|neck|head)/.test(j) ? '胴' : '脚' }));

function checkFlow(book: Notebook, samples: readonly Sample[]): void {
  const n = samples.length, at = (i: number): Rig => samples[clamp(i, 0, n - 1)]!.rig;
  for (let i = 0; i < n; i++) for (const { j, label, side, group } of FLOW) {
    const [a, b, c] = [at(i - 1), at(i), at(i + 1)], [pa, pb, pc] = [a.pos(j), b.pos(j), c.pos(j)], [qa, qb, qc] = [a.rot(j), b.rot(j), c.rot(j)];
    const kinds = [
      [qAngle(qb, qc), LIMIT.spin, '度', `${label}が急に回る（向きが裏返る）: 1/60秒で `, ''],
      [dist(pb, pc) * 100, LIMIT.step, 'cm', `${label}が飛ぶ: 1/60秒で `, ' 動く'],
      [dist(sub(pc, pb), sub(pb, pa)) * 100, LIMIT.jerk, 'cm', `${label}の動きが急に変わる（カクッとする）: 1/60秒で、なめらかな動きから `, ' ずれる'],
      [qAngle(qMul(qInv(qb), qc), qMul(qInv(qa), qb)), LIMIT.twitch, '度', `${label}の回り方が急に変わる（カクッとする）: 1/60秒で、なめらかな動きから `, ' ずれる'],
    ] as const;
    // 1つの腕・脚・胴では、いちばん元に近いこと（裏返る → 飛ぶ → カクッ）を1つだけ言う
    const k = kinds.findIndex(([value, limit]) => value > limit), hit = kinds[k];
    if (hit) book.note(i, side, hit[3], hit[0], hit[0] / hit[1] + 100 * (kinds.length - k), hit[2], null, (w, v) => w.of + hit[3] + v + hit[4], `${group}の動き`);
  }
  // 器具は、部品の真ん中で見る
  const middle = (i: number, k: number): Vec3 | null => { const p = samples[clamp(i, 0, n - 1)]!.pieces[k]; return p ? bound(p.part).c : null; };
  for (let i = 0; i < n; i++) samples[i]!.pieces.forEach(({ name }, k) => {
    const [a, b, c] = [middle(i - 1, k), middle(i, k)!, middle(i + 1, k)];
    if (!a || !c) return;
    const bent = dist(sub(c, b), sub(b, a)) * 100;
    book.note(i, 'C', `${name}が飛ぶ`, bent, bent - LIMIT.jerk, 'cm', null, (_, v) => `${name}の動きが急に変わる（カクッとする・飛ぶ）: 1/60秒で、なめらかな動きから ${v} ずれる`);
  });
}
