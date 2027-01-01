// 骨組みの計算（src/forms/rig.ts・math.ts・shape.ts）のテスト。手足が書いた所へ行くか、骨の長さと曲がる向きが人の形のままか、飛ばないか
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anglesOf } from '../src/forms/angles.ts';
import { FLOOR, bench, distanceTo, placed } from '../src/forms/gear.ts';
import { add, addScaled, angleBetween, across, dist, dot, flip, lerp, norm, qAngle, qAxis, qBetween, qFlip, qFrame, qInv, qMul, qRot, qSlerp, qTwist, scale, sub } from '../src/forms/math.ts';
import { aside, feet, hold, lieOn, lieOnFloor, sitAt, sitOn, stand, touchAt } from '../src/forms/motion.ts';
import { HALF_FOOT, LEG_STRETCH, MAX_STRETCH, SIZE, restFrame, shoulderOf, solve } from '../src/forms/rig.ts';
import { BALLS, ballsOf } from '../src/forms/shape.ts';
import { JOINTS, SURFACE, restOf } from '../src/forms/skeleton.ts';

const near = (a, b, within, message) => assert.ok(Math.abs(a - b) <= within, `${message}: ${a}（${b} ± ${within}）`);
const same = (a, b, within, message) => assert.ok(a.every((x, i) => Math.abs(x - b[i]) <= within), `${message}: [${a.map(x => x.toFixed(4))}]（[${b.map(x => x.toFixed(4))}] ± ${within}）`);
const SIDES = ['L', 'R'], other = { L: 'R', R: 'L' };

/** いつも同じ並びの、でたらめな数 */
function dice(seed) { return (lo, hi) => { seed = (seed * 1664525 + 1013904223) >>> 0; return lo + ((hi - lo) * seed) / 2 ** 32; }; }
const anyWay = r => norm([r(-1, 1), r(-1, 1), r(-1, 1)]);
/** 左右ばらばらの、でたらめな姿勢（人にはできない形も混じる） */
function anyPose(r) {
  const arm = side => (r(0, 1) < 0.5 ? { upper: anyWay(r), bend: r(5, 145), toward: anyWay(r), turn: r(0, 180), wrist: r(-20, 40), close: r(0, 1) }
    : { grip: [side * r(-0.2, 0.6), r(0.5, 1.9), r(-0.4, 0.6)], thumb: anyWay(r), elbow: anyWay(r), wrist: r(0, 25) });
  const leg = side => (r(0, 1) < 0.5 ? { sole: [side * r(0.05, 0.35), r(0, 0.2), r(-0.3, 0.5)], out: r(0, 40), heel: r(0, 45) } : { thigh: anyWay(r), bend: r(0, 140), ankle: r(-50, 25) });
  return {
    hips: [r(-0.1, 0.1), r(0.4, 0.95), r(-0.2, 0.2)], lean: r(-90, 90), turn: r(-40, 40), tilt: r(-15, 15), spine: r(-25, 50), side: r(-20, 20), twist: r(-30, 30), neck: r(-30, 40), look: r(-40, 40),
    blades: { L: { up: r(-8, 15), back: r(-12, 18) }, R: { up: r(-8, 15), back: r(-12, 18) } }, arms: { L: arm(1), R: arm(-1) }, legs: { L: leg(1), R: leg(-1) },
  };
}
const poses = (n, seed = 5) => { const r = dice(seed); return Array.from({ length: n }, () => anyPose(r)); };
const LEGS = feet({ width: 0.3 });

test('手は行き先にぴったり来て、握る向きと手首の反りも、書いたとおりになる', () => {
  let tried = 0;
  for (const lean of [0, 45, 80]) for (const style of ['over', 'under', 'neutral']) for (const width of [0.2, 0.45, 0.8]) for (const [up, front] of [[-0.45, 0.15], [-0.3, 0.3], [0, 0.3], [0, 0.45], [0.3, 0.2], [0.5, 0.1]]) for (const wrist of [-10, 0, 20]) {
    const body = stand({ lean, bend: 20 }), s = shoulderOf(body), at = [0, s[1] + up, s[2] + front], arms = hold(at, { width, style, elbow: [0.4, -1, -0.5], wrist }), rig = solve({ ...body, arms });
    if (rig.arm.L.miss > 0) continue;
    tried++;
    for (const side of SIDES) {
      const grip = side === 'L' ? arms.grip : flip(arms.grip), thumb = side === 'L' ? arms.thumb : flip(arms.thumb), state = rig.arm[side], what = `${style} 幅${width} 上${up} 前${front} 反り${wrist} 胴${lean}`;
      same(state.grip, grip, 1e-9, `握りの中心 ${what}`); near(angleBetween(state.thumb, thumb), 0, 1e-4, `親指の側 ${what}`);
      near(anglesOf(rig).arm[side].wrist, wrist, 0.01, `手首の反り ${what}`);
    }
  }
  assert.ok(tried > 250, `届いた形 ${tried}`);
  // 手のひらを向ける方で書く（手をつく）
  const { arm } = solve({ ...stand(), arms: touchAt([0.3, 1.1, 0.35], [0, -1, 0], [-1, 0, 0], [1, -0.5, -0.5]) });
  same(arm.L.grip, [0.3, 1.1, 0.35], 1e-9, '手のひらの真ん中'); near(angleBetween(arm.L.palm, [0, -1, 0]), 0, 0.01, '手のひらの向き');
});

test('手足が届かないときは、足りない長さが miss に出る。伸ばしきらず、折りたたみすぎない', () => {
  const body = stand(), far = [0.2, 1.4, 1.2], reach = solve({ ...body, arms: { grip: far, thumb: [-1, 0, 0], elbow: [0, -1, 0] } }).arm.L;
  assert.ok(reach.miss > 0.4); near(reach.miss, dist(reach.grip, far), 1e-9, '手と行き先の間'); near(reach.stretch, MAX_STRETCH, 1e-9, '伸び');
  const close = solve({ ...body, arms: { grip: shoulderOf(body), thumb: [-1, 0, 0], elbow: [0, -1, 0] } }).arm.L;
  assert.ok(close.miss > 0 && close.bend <= 155 + 1e-9, `近すぎる: miss ${close.miss} 肘 ${close.bend}`);
  const legs = solve({ ...body, hips: [0, 1, 0], arms: touchAt([0.3, 1.1, 0.3], [0, 0, 1], [0, 1, 0], [1, 0, 0]) }).leg.L;
  assert.ok(legs.miss > 0.09 && legs.stretch <= LEG_STRETCH + 1e-9, `宙に浮いた足: miss ${legs.miss}`);
  assert.equal(solve({ ...body, arms: touchAt([0.3, 1.1, 0.3], [0, 0, 1], [0, 1, 0], [1, 0, 0]) }).leg.L.miss, 0, '立てば届く');
});

test('肘と膝は、曲がる向きにしか曲がらない（手は上腕の前へ、足は太ももの後ろへ行く）', () => {
  for (const pose of poses(600)) {
    const rig = solve(pose);
    for (const s of SIDES) {
      const fore = qRot(qInv(rig.rot(`arm${s}`)), sub(rig.pos(`hand${s}`), rig.pos(`fore${s}`))), shin = qRot(qInv(rig.rot(`thigh${s}`)), sub(rig.pos(`foot${s}`), rig.pos(`shin${s}`)));
      assert.ok(fore[2] > -0.01, `肘 ${rig.arm[s].bend}`); assert.ok(shin[2] < 0.001, `膝 ${rig.leg[s].bend}`);
      near(angleBetween(sub(rig.pos(`fore${s}`), rig.pos(`arm${s}`)), sub(rig.pos(`hand${s}`), rig.pos(`fore${s}`))), rig.arm[s].bend, 6, '肘の曲げは、骨の間の角度'); // 前腕は少し外へ開いて付いているので、深く曲げると 5度ほどずれる
      near(angleBetween(sub(rig.pos(`shin${s}`), rig.pos(`thigh${s}`)), sub(rig.pos(`foot${s}`), rig.pos(`shin${s}`))), rig.leg[s].bend, 3, '膝の曲げは、骨の間の角度');
    }
  }
});

test('骨の長さは、どんな姿勢でも変わらない', () => {
  const center = [['pelvis', 'spine1'], ['spine1', 'spine2'], ['spine2', 'chest'], ['chest', 'neck'], ['neck', 'head']];
  const side = [['chest', 'clav'], ['clav', 'arm'], ['arm', 'fore'], ['fore', 'twist'], ['fore', 'hand'], ['hand', 'fingA'], ['fingA', 'fingB'], ['hand', 'thumb'], ['pelvis', 'thigh'], ['thigh', 'shin'], ['shin', 'foot'], ['foot', 'toes']];
  const bones = [...center, ...SIDES.flatMap(s => side.map(b => b.map(j => (j === 'chest' || j === 'pelvis' ? j : j + s))))];
  for (const pose of poses(300)) { const rig = solve(pose); for (const [a, b] of bones) near(dist(rig.pos(a), rig.pos(b)), dist(restOf(a), restOf(b)), 1e-9, `${a}–${b}`); }
});

test('右は左の鏡写し。左右を入れかえて書くと、左右を入れかえた形になる', () => {
  const twin = solve({ ...stand({ lean: 30, bend: 40 }), blades: { back: 8 }, arms: hold([0, 0.9, 0.35], { width: 0.5, elbow: [1, 0, -1] }) });
  const flips = v => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Array.isArray(x) ? flip(x) : x]));
  const mirror = p => ({ ...p, hips: flip(p.hips), turn: -p.turn, tilt: -p.tilt, side: -p.side, twist: -p.twist, look: -p.look, blades: { L: p.blades.R, R: p.blades.L }, arms: { L: flips(p.arms.R), R: flips(p.arms.L) }, legs: { L: flips(p.legs.R), R: flips(p.legs.L) } });
  const swap = j => (/[LR]$/.test(j) ? j.slice(0, -1) + other[j.at(-1)] : j);
  for (const [a, b] of [[twin, twin], ...poses(100).map(p => [solve(p), solve(mirror(p))])]) for (const j of JOINTS) {
    same(b.pos(swap(j)), flip(a.pos(j)), 1e-6, j); near(qAngle(b.rot(swap(j)), qFlip(a.rot(j))), 0, 1e-3, `${j} の回転`);
  }
});

test('補助の関節は、両どなりの骨のちょうど中間の回転。前腕の真ん中は、手首のひねりの半分', () => {
  for (const pose of poses(200)) {
    const rig = solve(pose);
    for (const s of SIDES) {
      for (const [a, half, b] of [[`clav${s}`, `sh${s}`, `arm${s}`], [`arm${s}`, `elb${s}`, `fore${s}`], ['pelvis', `hipj${s}`, `thigh${s}`], [`thigh${s}`, `kne${s}`, `shin${s}`]]) {
        const whole = qAngle(rig.rot(a), rig.rot(b));
        near(qAngle(rig.rot(a), rig.rot(half)), whole / 2, 1e-4, `${a}–${half}`); near(qAngle(rig.rot(half), rig.rot(b)), whole / 2, 1e-4, `${half}–${b}`);
        same(rig.pos(half), rig.pos(b), 1e-12, half);
      }
      near(qAngle(rig.rot(`fore${s}`), rig.rot(`twist${s}`)), Math.min(Math.abs(rig.arm[s].turn / 2), 360 - Math.abs(rig.arm[s].turn / 2)), 1e-3, '前腕の真ん中');
    }
  }
});

test('腕を上げると、肩も上がる。上げるほど大きく、すくめる・寄せるも効く', () => {
  const body = stand(), heights = [0, 30, 60, 90, 120, 150, 175].map(d => shoulderOf(body, aside(d, 20))[1] - shoulderOf(body)[1]);
  near(heights[1], 0, 1e-9, '30度までは動かない');
  for (let i = 2; i < heights.length; i++) assert.ok(heights[i] > heights[i - 1] + 0.003, `上がった高さ ${heights}`);
  assert.ok(heights[3] > 0.015 && heights[3] < 0.05, `真横 ${heights[3]}`); assert.ok(heights[6] > 0.05 && heights[6] < 0.11, `真上 ${heights[6]}`);
  const down = [0, -1, 0];
  assert.ok(shoulderOf(body, down, { up: 10 })[1] > shoulderOf(body)[1] + 0.015, 'すくめる'); assert.ok(shoulderOf(body, down, { back: 15 })[2] < shoulderOf(body)[2] - 0.02, '寄せる');
});

test('足の置き方: つま先の開き・かかと上げ・斜めの台', () => {
  const plant = legs => solve({ hips: [0, 0.8, 0], arms: { upper: [0, -1, 0], bend: 10, toward: [0, 0, 1], turn: 90 }, legs }).leg;
  for (const out of [0, 18, 40]) {
    const { L, R } = plant({ sole: [0.15, 0, 0.05], out }), way = [Math.sin(out * Math.PI / 180), 0, Math.cos(out * Math.PI / 180)];
    assert.equal(L.miss, 0); same(L.tip, addScaled([0.15, 0, 0.05], way, HALF_FOOT), 1e-9, `つま先 ${out}度`); same(L.heel, addScaled([0.15, 0, 0.05], way, -HALF_FOOT), 1e-9, `かかと ${out}度`); same(R.tip, flip(L.tip), 1e-9, '右');
  }
  const flat = plant({ sole: [0.1, 0.2, 0], out: 10 }).L, up = plant({ sole: [0.1, 0.2, 0], out: 10, heel: 35 }).L;
  same(up.tip, flat.tip, 1e-9, 'かかとを上げても、つま先はそのまま'); near(up.heel[1], 0.2 + 0.19 * Math.sin(35 * Math.PI / 180), 0.03, 'かかとの高さ');
  // 45度の台（レッグプレス）: 足の裏の両端が、台の面にある
  const n = norm([0, 1, -1]), toe = norm([0, 1, 1]), sole = [0.15, 0.75, 0.45], slope = plant({ sole, up: n, toe, out: 12 }).L;
  assert.equal(slope.miss, 0); near(dot(sub(slope.tip, sole), n), 0, 1e-9, 'つま先は面の上'); near(dot(sub(slope.heel, sole), n), 0, 1e-9, 'かかとは面の上'); assert.ok(dot(sub(slope.tip, slope.heel), toe) > 0.24, 'つま先は上の方');
  // 膝は、つま先の方か、書いた方へ出る
  const knee = l => { const rig = solve({ hips: [0, 0.6, -0.1], arms: { upper: [0, -1, 0], bend: 10, toward: [0, 0, 1], turn: 90 }, legs: l }); return rig.pos('shinL')[0]; };
  assert.ok(knee(feet({ width: 0.4, out: 35 })) > knee(feet({ width: 0.4, out: 0 })) + 0.05, 'つま先を開くと、膝も外へ'); assert.ok(knee({ ...feet({ width: 0.4 }), knee: [-0.5, 0.6, 1] }) < knee(feet({ width: 0.4 })) - 0.05, '書いた方へ');
  // 浮いた足のつま先の開きも、膝の曲げに関わらず out のとおり（省くと、休めの姿勢の 18度）
  for (const bend of [6, 95]) for (const [out, want] of [[6, 6], [undefined, 18]]) {
    const rig = solve({ ...stand(), arms: { upper: [0, -1, 0], bend: 10, toward: [0, 0, 1], turn: 90 }, legs: { thigh: [0, 0, 1], bend, ankle: 5, out } });
    for (const s of SIDES) { near(anglesOf(rig).leg[s].footTwist, want, 0.5, `膝 ${bend} つま先の開き`); near(anglesOf(rig).leg[s].knee, bend, 0.5, '膝'); }
  }
});

/** 部位の皮ふと、面とのすき間（m。めり込むと負） */
const gapOf = (rig, parts, gear) => Math.min(...ballsOf(rig).filter(b => parts.includes(b.ball.part)).flatMap(b => placed(gear).map(p => distanceTo(p, b.p) - b.r)));
const REST_ARMS = { upper: [0.3, -1, 0], bend: 30, toward: [0, 0, 1], turn: 90 };

test('立つと足の裏が床に、寝る・座ると背中とお尻が台に、ぴったり付く', () => {
  for (const bend of [3, 8, 40, 90, 120]) for (const lean of [0, 30, 60]) for (const y of [0, 0.3]) {
    const { leg } = solve({ ...stand({ bend, lean, y, width: 0.34 }), arms: REST_ARMS });
    for (const s of SIDES) { near(leg[s].miss, 0, 1e-9, '足が届く'); near(leg[s].heel[1], y, 1e-9, 'かかと'); near(leg[s].tip[1], y, 1e-9, 'つま先'); near(leg[s].bend, bend, 0.5, '膝の曲げ'); }
  }
  const legs = { thigh: [0, 0.3, 1], bend: 80 }, touches = (body, gear, parts, what, most = 0.5) => { const gap = gapOf(solve({ ...body, arms: REST_ARMS, legs }), parts, gear) * 100; assert.ok(gap < most && gap > -4, `${what}: すき間 ${gap.toFixed(1)}cm`); };
  for (const back of [0, 30, 60, 80]) for (const spine of [0, -14]) { const seat = bench({ back }), body = sitOn(seat, { spine }); touches(body, seat, ['back'], `背もたれ ${back}度の背中（反り ${spine}）`); touches(body, seat, ['hips'], `背もたれ ${back}度のお尻（反り ${spine}）`); }
  const floor = { name: '床', parts: [{ shape: 'box', at: [0, -0.5, 0], size: [4, 1, 4], look: 'dark' }] };
  touches(lieOnFloor(), floor, ['back'], '床に寝た背中'); touches(lieOnFloor(), floor, ['hips'], '床に寝たお尻');
  touches(lieOn({ ...FLOOR, along: [0, 0, 1] }, { down: true }), floor, ['back', 'waist'], 'うつ伏せの胸と腹');
  for (const lean of [0, 30]) touches(sitAt(bench().seat, { lean }), bench(), ['hips'], `座ったお尻（胴 ${lean}度）`, 1); // この置き方では、本物の皮ふは 1.0〜1.2cm 浮いている（球には、股の皮ふを筋肉へ寄せる補正が入っていない。種目ごとの本物の皮ふは、avatar-skin.test.mjs で見る）
});

test('首は、1つの数でも、付け根と頭の付け根に分けても書ける。分けると、前を向いたまま頭を後ろへ引ける', () => {
  const head = neck => { const rig = solve({ ...stand(), hips: [0, 0.9, 0], neck, arms: REST_ARMS }); return { neck: anglesOf(rig).trunk.neck, nose: rig.at('head', [0, 1.585, 0.118]) }; };
  same(head(-10).nose, head([-5, -5]).nose, 1e-9, '半分ずつ'); near(head([-20, 12]).neck, -8, 0.01, '顔の向きは、合計のぶんだけ');
  assert.ok(head([-20, 12]).nose[2] < head(-8).nose[2] - 0.02, '鼻が、同じ向きのまま 2cm より後ろへ');
});

test('でたらめな姿勢でも、数にならない値が出ない。回転の長さは 1 のまま', () => {
  const r = dice(9);
  for (const pose of [...poses(3000, 9), ...poses(200, 3).map(p => ({ ...p, arms: { grip: p.hips, thumb: [0, 0, 0], elbow: [0, 0, 0] }, legs: { sole: p.hips } })),
    // 向きが、ちょうど真上・真下・手前に重なる所
    ...[[0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 0, 0]].flatMap(v => [[0, 1, 0], [0, 0, 1], [0, 0, -1]].map(w => ({ hips: [0, 0.9, 0], arms: { upper: v, bend: 0, toward: w, turn: r(0, 180) }, legs: { thigh: v, bend: 0, toward: w } })))]) {
    const { frame } = solve(pose);
    assert.ok([...frame.p, ...frame.q].every(Number.isFinite), JSON.stringify(pose));
    for (let i = 0; i < frame.q.length; i += 4) near(Math.hypot(...frame.q.slice(i, i + 4)), 1, 1e-5, '回転の長さ');
  }
});

test('少し変えたら、少しだけ変わる（人にできる腕と脚なら、どこでも飛ばない）', () => {
  const r = dice(21), step = 1e-5, moved = [];
  while (moved.length < 1000) {
    const body = stand({ lean: r(-10, 80), bend: r(10, 100), spine: r(-10, 20) }), s = shoulderOf(body), a = { grip: addScaled(s, anyWay(r), r(0.25, 0.57)), thumb: anyWay(r), elbow: anyWay(r), wrist: r(-5, 25) };
    const rig = solve({ ...body, arms: a }), { elbow, twist, turn, wrist, wristSide, behind, across: inside } = anglesOf(rig).arm.L;
    if (rig.arm.L.miss || elbow < 8 || elbow > 145 || Math.abs(twist) > 90 || turn < 0 || turn > 180 || Math.abs(wrist) > 45 || Math.abs(wristSide) > 45 || behind > 50 || inside > 40) continue;
    const by = anyWay(r), next = solve({ ...body, hips: addScaled(body.hips, by, step), lean: body.lean + step * 57, arms: { ...a, grip: addScaled(a.grip, by, -step), thumb: addScaled(a.thumb, by, step), elbow: addScaled(a.elbow, by, step), wrist: a.wrist + step * 57 } });
    moved.push(Math.max(...JOINTS.map(j => Math.max(dist(rig.pos(j), next.pos(j)), qAngle(rig.rot(j), next.rot(j)) / 57))) / step);
  }
  moved.sort((x, y) => x - y);
  assert.ok(moved[Math.floor(moved.length * 0.99)] < 30, `99% の所 ${moved[Math.floor(moved.length * 0.99)]}倍`);
  // 肘を出す方が、肩と手を結ぶ線にほとんど重なる所だけは、肘がどちらへも行ける
  assert.ok(moved.filter(x => x > 150).length <= 3, `150倍をこえた所 ${moved.filter(x => x > 150).map(Math.round)}`);
});

test('休めの姿勢: 角度は全部ほぼ 0。体の球は、皮ふの目安と 2cm 以内で合う', () => {
  const f = restFrame();
  JOINTS.forEach((j, i) => { same([...f.p.slice(i * 3, i * 3 + 3)], restOf(j), 1e-6, j); same([...f.q.slice(i * 4, i * 4 + 4)], [0, 0, 0, 1], 0, j); });
  const trunk = BALLS.filter(b => ['head', 'neck', 'back', 'waist', 'hips', 'thigh'].includes(b.part)), rim = (y, sign) => Math.max(...trunk.filter(b => Math.abs(b.rest[1] - y) < b.r).map(b => sign * b.rest[2] + Math.sqrt(b.r ** 2 - (b.rest[1] - y) ** 2)));
  for (const [y, z] of SURFACE.back) near(rim(y, -1), -z, 0.02, `背中側 高さ ${y}`);
  for (const [y, z] of SURFACE.front.filter(([h]) => h < 1.45 || h > 1.55)) near(rim(y, 1), z, 0.02, `お腹側 高さ ${y}`);
  assert.ok(Math.min(...BALLS.map(b => b.rest[1] - b.r)) > -0.005, '床にめり込まない');
  near(SIZE.upperArm + SIZE.foreArm, dist(restOf('armL'), restOf('foreL')) + dist(restOf('foreL'), restOf('handL')), 1e-9, '腕の長さ');
});

test('体の球は、曲げた関節で皮ふと同じだけ縮む。まっすぐなら縮まない', () => {
  const at = bend => ballsOf(solve({ ...stand(), arms: { upper: [0, -1, 0], bend, toward: [0, 0, 1], turn: 0 } })), k = BALLS.findIndex(b => b.part === 'upperArm' && b.side === 'L' && b.weights.length > 1 && b.rest[1] < 1.2);
  assert.ok(k >= 0); assert.ok(at(120)[k].r < at(10)[k].r && at(120)[k].r > 0.5 * BALLS[k].r, `${at(10)[k].r} → ${at(120)[k].r}`);
  for (const { ball, r } of at(10)) assert.ok(r <= ball.r + 1e-9);
});

test('回転の道具: 向きを合わせる・中間・ひねり・鏡写し。真逆や長さ 0 でも、決まった答えを返す', () => {
  const r = dice(2);
  for (let i = 0; i < 300; i++) {
    const a = anyWay(r), b = anyWay(r), c = anyWay(r), d = anyWay(r), q = qFrame(a, b, c, d), n = anyWay(r), t = r(-179, 179);
    same(qRot(q, a), c, 1e-9, 'a は c へ'); near(dot(qRot(q, across(b, a)), across(d, c)), 1, 1e-9, 'b は d の側へ');
    same(qRot(qBetween(a, c), a), c, 1e-9, 'いちばん小さい回転'); near(qAngle([0, 0, 0, 1], qBetween(a, c)), angleBetween(a, c), 1e-6, 'その角度');
    near(qTwist(qMul(qBetween(n, c), qAxis(n, t)), n), t, 1e-6, 'ひねりだけを取り出す');
    same(qRot(qFlip(q), flip(b)), flip(qRot(q, b)), 1e-9, '鏡写し');
    const half = qSlerp(q, qBetween(a, b), 0.5); near(qAngle(q, half), qAngle(half, qBetween(a, b)), 1e-5, '中間');
  }
  for (const v of [[0, 1, 0], [0, 0, 1], [1, 0, 0]]) same(qRot(qBetween(v, scale(v, -1)), v), scale(v, -1), 1e-9, '真逆');
  assert.equal(across([0, 2, 0], [0, 1, 0]), null); same(norm([0, 0, 0]), [0, 0, 0], 0, '長さ 0'); same(lerp([0, 0, 0], [1, 2, 4], 0.5), [0.5, 1, 2], 1e-12, '中間の点');
  same(add([1, 2, 3], [1, 1, 1]), [2, 3, 4], 0, '足す');
});
