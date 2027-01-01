// 器具（src/forms/gear.ts）とマシン（machines.ts）の、形・寸法・握る所と、描く側（src/avatar/props.ts）が動かすだけで済むことのテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { frameMove, viewAxes } from '../src/forms/camera.ts';
import { checkMove } from '../src/forms/check.ts';
import {
  EZ_GRIP, PLATE_R, abWheel, barbell, bench, cableBar, cableTower, calfBlock, closeGrip, crossBench, dipBars, distanceTo, dumbbell, ezBar, footPlate, grip, handle, joined, latBar, latMachine, lever, mat, mirrored, pad, placed, pullUpBar, put,
  roller, rope, smithBar, smithRack, stack, step, turned, weight,
} from '../src/forms/gear.ts';
import { cableStation, chestPress, lateralRaise, legCurl, legExtension, legPress, pecDeck, rowSeat } from '../src/forms/machines.ts';
import { add, addScaled, dist, dot, flip, lerp, norm, qAxis, qRot, sub, IDENTITY } from '../src/forms/math.ts';
import { FORM_LIST, loadMove } from '../src/forms/index.ts';
import { poseAt } from '../src/forms/motion.ts';
import { createProps } from '../src/avatar/props.ts';

const near = (a, b, within, message) => assert.ok(Math.abs(a - b) <= within, `${message}: ${a}（${b} ± ${within}）`);
const AT = [0.3, 1.1, -0.2], Q = qAxis([0.3, 1, -0.4], 70);

/** 置き場所を変えられる器具の全部（左右対称なもの） */
const SYMMETRIC = {
  バーベル: barbell(), 腰の筒つきのバーベル: barbell([0, 0, 0], { pad: true }), EZバー: ezBar(), ダンベル: dumbbell(), ケーブルのバー: cableBar([0, 0, 0]), ラットのバー: latBar([0, 0, 0]), 狭い取っ手: closeGrip([0, 0, 0]), 片手の取っ手: handle([0, 0, 0], [1, 0, 0], [0, 0, 1]),
  ローラー: abWheel([0, 0, 0]), 平らなベンチ: bench(), 斜めのベンチ: bench({ back: 30 }), 椅子: bench({ back: 80 }), 台: step([0, 0.2, 0]), カーフレイズの台: calfBlock(), マット: mat(), 丸いパッド: roller([0, 0, 0]), 平たいパッド: pad([0, 0, 0], [0, 1, 0]), 握り: grip([0, 0, 0], [1, 0, 0]),
  足の板: footPlate([0, 0, 0], [0, 1, 0], [0, 0, 1]), 重りの束: stack([0, 0, 0]), 持ち上がる重り: weight([0, 0, 0], 0.2), ケーブルの柱: cableTower([0, 1.2, 0]), ラットプルダウンの台: latMachine({ seat: 0.42, thigh: { y: 0.59, z: 0.25 }, pulley: [0, 2.1, 0.2] }),
  スミスの柱: smithRack(0, { top: 1.3, low: 0.8 }), スミスのバー: smithBar([0, 0, 0]), 懸垂の棒: pullUpBar(), ディップの棒: dipBars(),
};
/** 部品の、置いたあとの角や端の点 */
const corners = p => (p.shape === 'rod' ? [p.from, p.to] : [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z => add(p.at, qRot(p.q ?? IDENTITY, [(x * p.size[0]) / 2, (y * p.size[1]) / 2, (z * p.size[2]) / 2]))))));
const holds = g => placed(g).filter(p => p.hold);
/** 握りの中心 p が、握る棒の真ん中の線に乗っているか */
const inHand = (g, p) => Math.min(...holds(g).map(b => distanceTo(b, p) + b.r)) < 1e-3;
const widthOf = parts => { const x = parts.flatMap(p => corners(p).map(c => c[0])); return Math.max(...x) - Math.min(...x); };

test('置き方を変えても、形が変わらない（点と器具の距離が同じ）。部品の配列も同じもの', () => {
  const probe = [0.21, 0.13, 0.08];
  for (const [name, g] of Object.entries(SYMMETRIC)) {
    const base = { name: g.name, parts: g.parts }, moved = put(base, AT, Q), spun = turned(moved, [0.1, 0.2, 0.3], [1, 0, 0.2], 40);
    assert.equal(moved.parts, base.parts, name); assert.equal(spun.parts, base.parts, name);
    const p1 = add(AT, qRot(Q, probe)), pivot = [0.1, 0.2, 0.3], p2 = add(pivot, qRot(qAxis([1, 0, 0.2], 40), sub(p1, pivot)));
    placed(base).forEach((part, i) => {
      near(distanceTo(placed(moved)[i], p1), distanceTo(part, probe), 1e-9, `${name} を置く`);
      near(distanceTo(placed(spun)[i], p2), distanceTo(part, probe), 1e-9, `${name} を軸で回す`);
    });
  }
});

test('左右対称: どの部品にも、鏡に映した相手がいる', () => {
  const same = (a, b) => a.shape === b.shape && a.look === b.look && a.r === b.r && corners(a).every(p => corners(b).some(q => dist(p, q) < 1e-6));
  for (const [name, g] of Object.entries(SYMMETRIC)) {
    const parts = placed(g), twins = placed(mirrored(g));
    for (const p of parts) assert.ok(twins.some(q => same(p, q)), `${name}: ${JSON.stringify(p)}`);
  }
});

test('本物の寸法: バーの長さと太さ・重りの直径・ベンチの高さ', () => {
  const bar = placed(barbell([0, 1, 0])), held = bar.find(p => p.hold), plates = bar.filter(p => p.look === 'plate');
  near(widthOf(bar), 2.2, 1e-9, 'バーベルの長さ'); near(held.r * 2, 0.028, 1e-9, '握る所の太さ'); near(dist(held.from, held.to), 1.31, 1e-9, '握れる幅');
  assert.equal(plates.length, 2); for (const p of plates) near(p.r * 2, 0.45, 1e-9, '重りの直径');
  near(Math.min(...placed(barbell([0, PLATE_R, 0])).map(p => p.from[1] - p.r)), 0, 1e-9, '床に置いたバーの高さは PLATE_R');
  near(widthOf(placed(smithBar([0, 1, 0]))), 2.1, 1e-9, 'スミスのバー'); near(widthOf(placed(ezBar([0, 1, 0]))), 1.2, 1e-9, 'EZバー');
  const top = g => Math.max(...placed(g).filter(p => p.look === 'pad').flatMap(p => corners(p).map(c => c[1])));
  near(top(bench()), 0.43, 1e-9, '平らなベンチの高さ'); near(top(crossBench()), 0.43, 1e-9, '横向きのベンチの高さ'); near(top(step([0, 0.3, 0])), 0.3, 1e-9, '台の高さ');
  for (const g of [bench(), bench({ back: 30 }), bench({ back: 80 }), crossBench({ height: 0.4 }), calfBlock(), stack([0, 0, 0]), smithRack(0, { top: 1.3, low: 0.8 }), pullUpBar(), dipBars()]) {
    const low = Math.min(...placed(g).flatMap(p => corners(p).map(c => c[1])));
    near(low, 0.02, 0.031, `${g.name} は床に立つ`);
  }
});

test('ベンチの面: 背中とお尻の面が、クッションの表にぴったり乗っている', () => {
  for (const back of [0, 30, 80]) for (const s of [bench({ back }).back, bench({ back }).seat]) {
    const cushions = placed(bench({ back })).filter(p => p.look === 'pad'), on = add(s.point, s.along.map(x => x * 0.2)); // 角から 20cm 進んだ所
    near(Math.min(...cushions.map(p => distanceTo(p, on))), 0, 1e-6, `背もたれ ${back}度`);
    near(dot(norm(s.normal), norm(s.along)), 0, 1e-9, '面の向き');
  }
  const cross = crossBench({ z: -0.5 }), cushion = placed(cross).find(p => p.look === 'pad');
  near(distanceTo(cushion, cross.top.point), 0, 1e-6, '横向きの、上の面'); near(distanceTo(cushion, cross.edge), 0, 1e-6, '体の側の角');
});

test('握る所（hold）: 渡した場所が、握りの中心になる', () => {
  for (const g of [barbell(AT), ezBar(AT), dumbbell(AT, [0.2, 1, 0]), cableBar(AT), latBar(AT), handle(AT, [0, 1, 0], [0, 0, 1]), abWheel(AT), smithBar(AT), grip(AT, [0, 1, 0])]) {
    assert.ok(holds(g).length, g.name); if (g.name !== 'EZバー') assert.ok(inHand(g, AT), g.name);
  }
  for (const [name, { x, y, thumb }] of Object.entries(EZ_GRIP)) {
    const bar = holds(ezBar()).find(p => distanceTo(p, [x, y, 0]) + p.r < 1e-3);
    assert.ok(bar, `EZバー ${name}`); near(Math.abs(dot(norm(sub(bar.to, bar.from)), thumb)), 1, 1e-3, '親指の向きは、斜めの所に沿う');
  }
  for (const s of [1, -1]) {
    assert.ok(inHand(closeGrip(AT, [0, 0, 1], 0.13), add(AT, [s * 0.065, 0, 0])), '狭い取っ手'); assert.ok(inHand(dipBars(1.3, 0.56), [s * 0.28, 1.3, 0]), 'ディップの棒'); assert.ok(inHand(pullUpBar(2.3), [s * 0.4, 2.3, 0]), '懸垂の棒');
  }
  const block = calfBlock(); assert.ok(inHand(block, block.rail), 'カーフレイズの、手を添える棒');
  const hands = { L: { grip: [0.2, 1.5, 0.1], thumb: norm([0.2, 0.3, -1]) }, R: { grip: [-0.2, 1.5, 0.1], thumb: norm([-0.2, 0.3, -1]) } }, r = rope([0, 1.5, 0.4], hands);
  for (const { grip: at, thumb } of Object.values(hands)) {
    const part = holds(r).find(p => distanceTo(p, at) + p.r < 1e-3);
    assert.ok(part, 'ロープ'); near(dot(norm(sub(part.to, part.from)), thumb), 1, 1e-9, 'ロープは、握りの向きに手を通る');
  }
});

test('まとめる・左右を作る: joined は同じ場所のまま1つに、mirrored は左から右を作る', () => {
  const arm = joined('腕', lever([[0.3, 0, 0], [0.3, 1, 0.2]]), grip([0.3, 1, 0.2], [1, 0, 0])), right = placed(mirrored(put(arm, AT, Q))), left = placed(put(arm, AT, Q));
  assert.equal(arm.name, '腕'); assert.ok(inHand(arm, [0.3, 1, 0.2]));
  left.forEach((p, i) => corners(p).forEach(c => assert.ok(corners(right[i]).some(d => dist(flip(c), d) < 1e-9))));
});

test('床の棒: 枠・ベンチ・柱の床の棒は、足にも、ほかの器具の脚にも重ならない（checkMove が見ない、奥の枠も）', async () => {
  const along = p => [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map(k => add(p.at, qRot(p.q ?? IDENTITY, [0, (k - 0.5) * p.size[1], 0]))); // 角材は、縦が長い方
  for (const { id, label } of FORM_LIST) {
    const { rig, gear } = poseAt((await loadMove(id)).at, 0), low = g => placed(g).filter(p => p.shape === 'box' && p.at[1] < 0.1 && Math.min(...p.size) > 0.02);
    for (const { heel, tip } of [rig.leg.L, rig.leg.R]) if (Math.max(heel[1], tip[1]) < 0.02) for (const g of gear) for (const p of low(g)) {
      const gap = Math.min(...[0, 0.25, 0.5, 0.75, 1].map(k => distanceTo(p, add(lerp(heel, tip, k), [0, 0.02, 0])))) - 0.03;
      assert.ok(gap > 0.01, `${label}: ${g.name} の床の棒が、足に近すぎる（すき間 ${gap}）`);
    }
    const [bench, rack] = ['ベンチ', 'スミスの柱'].map(n => gear.find(g => g.name === n));
    if (bench && rack) for (const a of low(bench)) for (const b of low(rack)) {
      const gap = Math.min(...along(a).map(p => distanceTo(b, p))) - a.size[0] / 2;
      assert.ok(gap > 0.03, `${label}: ベンチの脚が、ラックの床の棒に重なる（すき間 ${gap}）`);
    }
  }
});

test('スミスの柱: いちばん低いバーのすぐ下にセーフティ、始めのバーのすぐ後ろに、フックを掛けるピンがある', async () => {
  for (const id of ['incline-smith-press', 'smith-shoulder-press']) {
    const { at } = await loadMove(id), gears = [0, 0.25, 0.5, 0.75, 1].map(u => poseAt(at, u).gear), left = (g, name) => placed(g.find(x => x.name === name)).filter(p => corners(p).every(c => c[0] > 0));
    const rack = left(gears[0], 'スミスの柱'), stop = rack.find(p => p.look === 'pad'), slides = gears.map(g => left(g, 'スミスのバー').find(p => p.r === 0.03)); // 柱に沿ってすべる金具
    const gap = Math.min(...slides.map(p => Math.min(p.from[1], p.to[1]))) - (stop.at[1] + stop.size[1] / 2);
    assert.ok(gap > 0 && gap < 0.02, `${id}: セーフティまで ${gap}`); near(stop.at[0], slides[0].from[0], 1e-9, 'バーの金具の真下'); near(stop.at[2], slides[0].from[2], 0.02, 'バーの金具の真下');
    const hook = left(gears[0], 'スミスのバー').filter(p => p.round), pins = rack.filter(p => p.look === 'steel');
    assert.ok(Math.min(...pins.flatMap(p => hook.map(h => distanceTo(h, lerp(p.from, p.to, 0.5))))) < 0.04, `${id}: フックの近くに、ピンがない`);
  }
});

test('ロープ: 滑車から手まで、横から見て1本のまっすぐな線。曲がるのは、手のすぐ前だけ', async () => {
  const { at } = await loadMove('face-pull'), side = p => norm([0, p.to[1] - p.from[1], p.to[2] - p.from[2]]);
  for (const u of [0, 0.25, 0.5, 0.75, 1]) {
    const { rig, gear } = poseAt(at, u), of = name => placed(gear.find(g => g.name === name)), strand = of('ロープ').find(p => p.round && p.to[0] > 0); // 結び目から、曲がり始める所まで
    assert.ok(Math.abs(dot(side(of('ケーブル')[0]), side(strand))) > Math.cos((3 * Math.PI) / 180), `u=${u}: 結び目で折れている`);
    assert.ok(dist(strand.to, rig.arm.L.grip) < 0.09, `u=${u}: 手から遠い所で曲がっている`);
  }
});

test('マット: 上の面は、床とほぼ同じ高さ（体も影も、マットの上に乗って見える）。体の近くでも透けず、影を落とさない', () => {
  for (const p of placed(mat())) { const top = p.at[1] + p.size[1] / 2; assert.ok(top < 0 && top > -0.001, `上の面 ${top}`); }
  const props = createProps(), meshes = g => { const out = []; props.update([g], poseAt(legExtension().at, 0).rig.frame); props.object.traverse(o => { if (o.isMesh) out.push(o); }); return out; };
  for (const m of meshes(mat())) { assert.equal(m.material.transparent, false); assert.equal(m.layers.mask, 2); } // 影の絵を作るカメラは、層 0 だけを見る
  for (const m of meshes(bench())) assert.equal(m.layers.mask, 1);
  props.dispose();
});

// ---------- マシン ----------

const MACHINES = { レッグエクステンション: legExtension(), レッグカール: legCurl(), レッグプレス: legPress(), チェストプレス: chestPress(), ペックデックフライ: pecDeck(), マシンラテラルレイズ: lateralRaise() };
const move = at => ({ info: { tempo: { out: 1.3, hold: 0.2, back: 1.3, rest: 0.2, work: 'out' } }, at });

test('マシン: 体が触れる所に触れ、めり込まず、握りから手が離れない（checkMove）', () => {
  for (const [name, m] of Object.entries(MACHINES)) assert.deepEqual(checkMove(move(m.at)), [], name);
  // 角度の範囲を変えても、体と器具が一緒に合う
  assert.deepEqual(checkMove(move(legPress({ to: 80, width: 0.42, out: 20, high: 0.05 }).at)), []); assert.deepEqual(checkMove(move(chestPress({ from: 105, to: 20, width: 0.62 }).at)), []);
});

test('マシン: 角度は、渡したとおりになる', () => {
  const bends = (m, pick) => [0, 1].map(u => pick(poseAt(m.at, u).rig));
  const at = ([a, b], [from, to], name) => { near(a, from, 0.5, `${name} の始め`); near(b, to, 0.5, `${name} の終わり`); };
  for (const [name, make] of Object.entries({ legExtension, legCurl, legPress })) at(bends(make({ from: 70, to: 30 }), rig => rig.leg.L.bend), [70, 30], name);
  at(bends(chestPress({ from: 100, to: 25 }), rig => rig.arm.L.bend), [100, 25], 'chestPress');
  const upper = rig => sub(rig.pos('foreL'), rig.pos('armL')); // 肩 → 肘
  at(bends(lateralRaise({ from: 20, to: 80 }), rig => Math.acos(-norm(upper(rig))[1]) * 180 / Math.PI), [20, 80], 'lateralRaise');
});

test('マシン: 回る腕の軸が、膝の関節と同じ所にある', () => {
  for (const make of [legExtension, legCurl]) for (const u of [0, 0.5, 1]) {
    const { rig, gear } = poseAt(make().at, u), arm = placed(gear.find(g => g.name === 'パッドの腕')), axle = arm[0], knee = rig.pos('shinL');
    near(axle.from[1], knee[1], 1e-6, '軸の高さ'); near(axle.from[2], knee[2], 1e-6, '軸の前後');
  }
});

test('動かすだけのときは、形を作り直さない（parts が同じ配列）。ケーブルだけは、長さが変わる', () => {
  const made = at => [barbell(at), barbell(at, { pad: true }), ezBar(at, qAxis([1, 0, 0], at[1] * 90)), dumbbell(at, [1, at[1], 0]), cableBar(at), latBar(at), closeGrip(at, [0, at[1], 1]), handle(at, [1, at[1], 0], [0, 0, 1]), abWheel(at), smithBar(at), grip(at, [1, at[1], 0]), roller(at, [1, at[1], 0]), pad(at, [0, at[1], 1]), footPlate(at, [0, 1, at[1]], [0, 0, 1]), weight(at, at[1])];
  made([0, 0, 0]).forEach((g, i) => assert.equal(g.parts, made(AT)[i].parts, g.name));
  const seat = rowSeat(), station = cableStation(seat.pulley, [0, 1, 0.6]);
  const moves = { ...Object.fromEntries(Object.entries(MACHINES).map(([k, m]) => [k, u => poseAt(m.at, u).gear])), ケーブル: u => [...seat.gear, ...station([0, 1, 0.6 - 0.4 * u])], バーベル: u => [barbell([0, 1 + u, 0])], ベンチ: () => [bench({ back: 30 })], スミス: u => [smithRack(0.2, { top: 1, low: 1 }), smithBar([0, 1 + u, 0.2])] };
  for (const [name, at] of Object.entries(moves)) {
    const a = at(0), b = at(1);
    assert.deepEqual(a.map(g => g.name), b.map(g => g.name), name);
    a.forEach((g, i) => { if (g.name !== 'ケーブル') assert.equal(g.parts, b[i].parts, `${name} の ${g.name}`); });
  }
});

test('重りの束: 始めの姿勢から、板が 3〜4cm 浮いている（下に着いて、力が抜けない）', () => {
  const edges = (g, side) => placed(g).filter(p => p.shape === 'box' && p.size[0] === 0.27).map(p => p.at[1] + (side * p.size[1]) / 2), seat = rowSeat();
  const starts = { ...Object.fromEntries(Object.entries(MACHINES).filter(([k]) => k !== 'レッグプレス').map(([k, m]) => [k, poseAt(m.at, 0).gear])), ケーブル: cableStation(seat.pulley, [0, 1, 0.6])([0, 1, 0.6]) };
  for (const [name, gear] of Object.entries(starts)) {
    const by = n => gear.find(g => g.name === n), gap = Math.min(...edges(by('持ち上がる重り'), -1)) - Math.max(...edges(by('重り'), 1));
    assert.ok(gap >= 0.03 && gap <= 0.045, `${name}: 板のすき間 ${gap}`); // となり合う板の、いつものすき間（4mm）も入る
  }
});

test('描く側: 動かしても形を作り直さず、1種目のメッシュは 40 まで', () => {
  const seat = rowSeat(), station = cableStation(seat.pulley, [0, 1, 0.6]), body = legExtension().at(0);
  const hands = u => ({ L: { grip: [0.1, 1.5, 0.4 - 0.3 * u], thumb: [0, 1, -u] }, R: { grip: [-0.1, 1.5, 0.4 - 0.3 * u], thumb: [0, 1, -u] } });
  const moves = { ...Object.fromEntries(Object.entries(MACHINES).map(([k, m]) => [k, m.at])), ロープ: u => ({ ...body, gear: [...seat.gear, rope([0, 1.6, 0.8 - 0.3 * u], hands(u)), ...station([0, 1.6, 0.8 - 0.3 * u])] }) };
  for (const [name, at] of Object.entries(moves)) {
    const props = createProps(), show = u => { const { rig, gear } = poseAt(at, u); props.update(gear, rig.frame); const out = []; props.object.traverse(o => { if (o.isMesh) out.push(o.geometry); }); return out; };
    show(0); show(0.1); show(0.2); // ケーブルは、続けて伸び縮みすると分かってから、部品ごとに動かす形に変わる
    const from = show(0.3), to = show(0.9);
    assert.ok(from.length > 0 && from.length <= 40, `${name}: メッシュ ${from.length}`);
    assert.ok(from.length === to.length && from.every((g, i) => g === to[i]), `${name}: 形を作り直している`);
    props.dispose(); assert.equal(props.object.children.length, 0, `${name}: 片付け`);
  }
});

test('描く側: 円い重りは1枚ずつのメッシュで、メッシュの場所が板の真ん中（奥の板から順に描かれる）', () => {
  const props = createProps(), g = barbell([0, 0.4, 0.1]), meshes = [];
  props.update([g], poseAt(legExtension().at, 0).rig.frame); props.object.updateMatrixWorld(true); props.object.traverse(o => { if (o.isMesh) meshes.push(o); });
  for (const p of placed(g).filter(x => x.look === 'plate')) assert.equal(meshes.filter(m => dist(new Vector3().setFromMatrixPosition(m.matrixWorld).toArray(), lerp(p.from, p.to, 0.5)) < 1e-6).length, 1);
  props.dispose();
});

/** 種目を、横の向き yaw・見下ろす角度 pitch から見たときに、器具がガラスになる度合い（0 = 黒いまま、1 = ガラス） */
const glassAt = async (id, yaw, pitch = 10) => {
  const { at } = await loadMove(id), props = createProps(), spot = frameMove(at, { yaw, pitch: 10, zoom: 1 }, 0.95), camera = new PerspectiveCamera(), looks = [];
  camera.position.set(...addScaled(spot.target, viewAxes(yaw, pitch).toCamera, spot.distance)); camera.updateMatrixWorld();
  for (const u of [0, 0.2, 0.5, 0.8, 1]) {
    const { rig, gear } = poseAt(at, u); props.update(gear, rig.frame, at);
    props.object.traverse(m => { if (m.isMesh && m.material.transparent) { m.onBeforeRender(null, null, camera); looks.push(m.material.uniforms.uVeil.value); } });
  }
  props.dispose();
  assert.ok(looks.length && looks.every(x => x === looks[0]), `${id}: 左右の円板か、動きの途中で、見え方が違う`);
  return looks[0];
};
test('描く側: 重りの円板は、体を隠す向きでは両側とも全体がガラスになり、隠さない向きでは黒いまま。動いている間は変わらない', async () => {
  for (const id of ['squat', 'overhead-press', 'barbell-curl']) assert.equal(await glassAt(id, 20), 0, id); // 斜め前から
  for (const id of ['squat', 'hip-thrust', 'bench-press']) assert.ok(await glassAt(id, 80) > 0.9, id); // 横から
  const smooth = (all, name) => assert.ok(Math.max(...all) - Math.min(...all) > 0.8 && all.every((x, i) => !i || Math.abs(x - all[i - 1]) < 0.2), `${name}と、急に切りかわる ${all}`);
  for (const [id, from] of [['squat', 30], ['pull-up', 60], ['skull-crusher', 150]]) smooth(await Promise.all(Array.from({ length: 25 }, (_, i) => glassAt(id, from + i * 2))), `${id}: 横に回す（2度ごと）`);
  for (const [id, yaw] of [['standing-cable-row', 0], ['leg-curl', 180]]) smooth(await Promise.all(Array.from({ length: 30 }, (_, i) => glassAt(id, yaw, 33 + i))), `${id}: 見下ろす（1度ごと）`);
});
test('描く側: 柱・枠・背もたれは、体を隠す向きでガラスになる。レバー・握り・バー・ディップの棒は、体の手前でも透けない', async () => {
  const see = gears => { const props = createProps(), { frame } = poseAt(legExtension().at, 0).rig; props.update(gears, frame); const out = []; props.object.traverse(m => { if (m.isMesh) out.push(m.material.transparent); }); props.dispose(); return out; };
  assert.ok(see([lever([[0, 0, 0], [0, 1, 0]]), dipBars(), latBar([0, 1, 0]), roller([0, 1, 0]), grip([0, 1, 0], [1, 0, 0])]).every(x => !x));
  for (const g of [bench({ back: 80 }), cableTower([0, 1, 0]), smithRack(0, { top: 1.6, low: 1 }), pullUpBar()]) assert.ok(see([g]).includes(true), g.name);
  assert.ok(see([cableTower([0, 1, 0])]).every(x => x), '滑車だけが、黒いまま残る');
  for (const back of [30, 80]) { const g = bench({ back }); for (const p of placed(g).filter(x => !x.veil)) assert.ok(Math.max(...corners(p).map(c => c[1])) < g.seat.point[1] + 0.03, `背もたれ ${back}度: 座面より上に、黒いまま残る部品がある`); }
  assert.ok(lateralRaise().at(0).gear.filter(g => g.name === '上げる腕').every(g => g.parts.filter(p => p.look === 'pad').every(p => p.veil)), 'マシンラテラルレイズのパッドが、後ろから見た前腕を隠す');
  assert.equal(await glassAt('lat-pulldown', 145), 0); assert.ok(await glassAt('lat-pulldown', 0) > 0.9, 'ラットプルダウンの柱が、正面から見た体を隠す');
});

test('描く側: 種目を何度替えても、柱はまとまったまま（部品ごとに分けるのは、続けて形の変わる器具だけ）', () => {
  const props = createProps(), { frame } = poseAt(legExtension().at, 0).rig;
  const meshes = y => { const gear = [cableTower([0, y, 1])]; props.update(gear, frame); props.update(gear, frame); return props.object.children[0].children.length; };
  const first = meshes(1.2);
  assert.deepEqual([1.65, 2.05, 0.75].map(meshes), [first, first, first]);
  props.dispose();
});
