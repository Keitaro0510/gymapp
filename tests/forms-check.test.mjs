// 動きの確かめ（src/forms/check.ts）のテスト。
// わざと1か所だけ壊した動きを、「何が・どこで・どれだけ」の分かる文で見つけるか。正しい動きと、見えないくらいのずれには、何も言わないか
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkMove } from '../src/forms/check.ts';
import { barbell, bench, cable, cableBar, dumbbell, footPlate, gear, mirrored, pullUpBar, rope, step, strut } from '../src/forms/gear.ts';
import { loadMove } from '../src/forms/index.ts';
import { add, addScaled, norm, sub } from '../src/forms/math.ts';
import { aim, armsDown, dumbbells, feet, fromHands, hold, kneel, lieOn, lieOnFloor, mix, reachTo, sitOn, stand, torso, touchAt, SPOT } from '../src/forms/motion.ts';

const TEMPO = { out: 2, hold: 0.3, back: 1.4, rest: 0.5, work: 'back' };
const say = (at, tempo = TEMPO) => checkMove({ info: { tempo }, at });
const quiet = (name, at) => test(`何も言わない: ${name}`, () => assert.deepEqual(say(at), []));
/** 書いた文が全部出る。1つの間違いに、文が多すぎない */
const finds = (name, at, ...lines) => test(`見つける: ${name}`, () => {
  const out = say(at), all = `\n  ${out.join('\n  ')}`;
  for (const l of lines) assert.ok(out.some(o => (l instanceof RegExp ? l.test(o) : o.startsWith(l))), `「${l}」がない:${all}`);
  assert.ok(out.length <= lines.length + 2, `文が多すぎる:${all}`);
});

// ---------- もとになる、正しい動き ----------

const squat = u => {
  const body = stand({ width: 0.42, out: 24, bend: mix(8, 122, u), lean: mix(9, 38, u), spine: -4, neck: mix(-4, -14, u), over: { point: SPOT.barOnBack, z: 0 } }), bar = torso(body).at(SPOT.barOnBack);
  return { ...body, blades: { back: 12 }, arms: hold(bar, { width: 0.76, elbow: [0.4, -1, -0.5], wrist: 20 }), gear: [barbell(bar)] };
};
/** スクワットの一部だけを変える */
const but = change => u => { const s = squat(u); return { ...s, ...change(s, u) }; };
const barAt = (s, dy = 0, dz = 0) => [barbell([0, s.arms.grip[1] + dy, s.arms.grip[2] + dz])];
const feetAt = (s, dy, dz) => ({ ...s.legs, sole: add(s.legs.sole, [0, dy, dz]) });

const flat = bench(), lying = lieOn(flat.back, { spine: -16, neck: 6 }), BLADES = { back: 18, up: -4 }, PRESS_TOUCH = ['hips', 'back', 'head'].map(part => ({ part, gear: flat.name }));
const press = (o = {}) => { // o.low = バーを、胸からさらに下げる長さ
  const grip = bar => hold(bar, { width: 0.75, elbow: [0, -1, 0], wrist: 20 }), chest = add(torso(lying).at(SPOT.barOnChest), [0, -(o.low ?? 0), 0]), top = reachTo(lying, add(chest, [0, 0.1 + (o.low ?? 0), -0.06]), [0, 1, -0.05], grip, 12, BLADES);
  return u => { const bar = mix(top, chest, u); return { ...lying, blades: BLADES, legs: feet({ width: 0.56, z: 0.4, out: 22 }), arms: grip(bar), gear: [flat, barbell(bar)], touch: o.touch ?? PRESS_TOUCH, ...o.scene?.(u) }; };
};
/** 腕を下ろして立つ（膝を軽く曲げ伸ばしする） */
const standing = (o = {}) => u => ({ ...stand({ width: 0.3, bend: mix(10, 40, u), ...o }), arms: armsDown() });
const STILL = stand({ width: 0.3, bend: 10 });

// ---------- 正しい動き・見えないくらいのずれ ----------

test('何も言わない: いまあるスクワット（src/forms/moves/squat.ts）', async () => assert.deepEqual(checkMove(await loadMove('squat')), []));
quiet('スクワット', squat);
quiet('ベンチプレス', press());
quiet('立って、膝を曲げ伸ばしする', standing());
quiet('足が 3mm 浮き、バーが手から 6mm 離れる（画面では見えない）', but((s, u) => ({ legs: feetAt(s, 0.003 * u, 0), gear: barAt(s, 0, 0.006 * u) })));
quiet('台の上に立つ（足で乗る台は、touch に書かなくてよい）', u => ({ ...standing({ y: 0.2 })(u), gear: [step([0, 0.2, 0.04])] }));
quiet('懸垂の棒にぶら下がって、膝を上げる（足も touch もなくてよい）', (() => {
  const arms = hold([0, 2.2, 0], { width: 0.62, elbow: [0.5, -1, 0] }), body = fromHands(arms, [0, -1, 0], { lean: 4 }, 12);
  return u => ({ ...body, arms, legs: { thigh: aim(mix(5, 85, u)), bend: mix(15, 80, u) }, gear: [pullUpBar(2.2)] });
})());
/** 四つんばい（床は硬いので、手のひらを 2cm 浮かせて置く）。hands・knees = 途中で前へずれる長さ */
const crawl = ({ hands = 0, knees = 0 } = {}) => u => {
  const body = kneel({ hip: mix(0, 8, u), lean: 86, spine: 10, z: -0.2 + knees * u });
  return { ...body, arms: { ...touchAt([0.2, 0, 0.4 + hands * u], [0, -1, 0], [-1, 0, 0.3], [1, 0, -0.6]), r: 0.02 }, touch: [{ part: 'knee', gear: '床' }, { part: 'hand', gear: '床' }] };
};
quiet('四つんばいで、体を前後に動かす', crawl());
quiet('45度の板を、足で押す（足は、動く板と一緒に動く）', (() => {
  const seat = bench({ back: 45, tilt: 0 }), body = sitOn(seat), up = norm([0, 1, -1]), toe = norm([0, 1, 1]), from = [0.16, 0.86, 0.62];
  return u => { const sole = addScaled(from, up, mix(-0.12, 0, u)); return { ...body, arms: armsDown({ out: 30, bend: 30 }), legs: { sole, up, toe, out: 8, moving: true }, touch: [{ part: 'back', gear: seat.name }, { part: 'hips', gear: seat.name }], gear: [seat, footPlate([0, sole[1], sole[2]], up, toe)] }; };
})());
/** 後ろの足の甲を、台に乗せて立つ。y = 足の裏の高さ */
const rearFoot = y => u => ({
  hips: [0, mix(0.84, 0.66, u), -0.02], lean: 10, arms: armsDown(), gear: [step([0, 0.3, -0.62], [0.5, 0.3])], touch: [{ part: 'foot', gear: '台', side: 'R' }],
  legs: { L: { sole: [0.1, 0, 0.14], out: 6 }, R: { sole: [-0.11, y, -0.6], up: [0, -1, 1], toe: [0, -1, -1], out: 0, knee: [0, -0.7, 1] } },
});
quiet('後ろの足の甲を、台に乗せて立つ（足の裏は宙を向く）', rearFoot(0.39));

// ---------- 足 ----------

finds('足が浮く', but((s, u) => ({ legs: feetAt(s, 0.03 * u, 0) })), /^左右の足が、床から 3cm 浮いている（u=0\.\d+〜1。最大は u=1）$/);
finds('足がすべる', but((s, u) => ({ legs: feetAt(s, 0, 0.02 * u) })), /^左右の足が、置いた所から 2cm 動く（u=0\.\d+〜1。最大は u=1）$/);
finds('片足だけ、床にめり込む', u => { const s = stand({ width: 0.3, bend: mix(25, 60, u) }); return { ...s, arms: armsDown(), legs: { L: s.legs, R: { ...s.legs, sole: [-0.15, -0.01, 0] } } }; }, '右の足が、床に 1cm めり込む（ずっと）');
finds('かかとだけ浮く', but((s, u) => ({ legs: { ...s.legs, sole: [0.21, 0.0218 * u, 0], up: [0, 1, 0.1763 * u] } })), /^左右の足のかかとが、床から 4\.\dcm 浮いている/);
finds('台にめり込む（薄い板でも、深さがそのまま出る）', u => ({ ...standing({ y: 0.17 })(u), gear: [step([0, 0.2, 0.04])] }), '左右の足が、台に 3cm めり込む（ずっと）');
finds('板と一緒に足が動くのに、moving がない', u => ({ ...stand({ width: 0.3, bend: 40, y: 0.2 }), hips: [0, 0.98, -0.05], legs: { ...feet({ width: 0.3 }), sole: [0.15, mix(0.2, 0.25, u), 0] }, arms: armsDown(), gear: [step([0, mix(0.2, 0.25, u), 0.04])] }), /^左右の足が、置いた所から（台と一緒に動く種目なら、moving: true） 5cm 動く/);

finds('甲を乗せた足が、台にめり込む', rearFoot(0.33), /^右の足が、台(のクッション)?に [345](\.\d)?cm めり込む/);
finds('甲を乗せた足が、台から浮く', rearFoot(0.45), /^右の足が、触れているはずの台から [5-9](\.\d)?cm 離れている（2cmまで。/);

// ---------- 手 ----------

finds('手がバーから離れる', but((s, u) => ({ gear: barAt(s, 0, -0.05 * u) })), /^左右の手が、バーベルの握る所から 5cm 離れる（u=0\.\d+〜1。最大は u=1）$/);
finds('右手だけ離れる', but((s, u) => ({ arms: { L: s.arms, R: { ...s.arms, grip: [-s.arms.grip[0], s.arms.grip[1] + 0.05 * u, s.arms.grip[2]], thumb: [1, 0, 0], elbow: [-0.4, -1, -0.5] } } })), /^右の手が、バーベルの握る所から 5cm 離れる/);
finds('手がバーに沿ってすべる', but((s, u) => ({ arms: { ...s.arms, grip: add(s.arms.grip, [0.06 * u, 0, 0]) } })), /^左右の手が、バーベルの棒に沿って 6cm すべる（2cmまで。/);
finds('握る向きが、棒と直角', but(s => ({ arms: { ...s.arms, thumb: [0, 0, 1] } })), '左右の手の向きが、握っているバーベルの棒と 90度 ずれている（20度まで。ずっと）');
finds('棒の端を握って、手がはみ出す', u => { const at = [0, mix(1.25, 1, u), 0.33]; return { ...STILL, arms: hold(at, { width: 0.48, elbow: [0.3, -1, -0.5] }), gear: [cableBar(at, 0.5)] }; }, /^左右の手が、ケーブルのバーの棒の端から 3cm はみ出す（1\.5cmまで。ずっと/);
finds('だれもバーを握っていない', u => ({ ...standing()(u), gear: [barbell([0, 0.225, 0.6])] }), '「バーベル」の握る所を、だれも握っていない');
finds('片手しかバーを握っていない', but(s => ({ arms: { L: s.arms, R: { upper: [-0.3, -1, 0], bend: 20, toward: [0, 0, 1], turn: 90 } } })), '右の手が、「バーベル」を握っていない');
finds('手が届かない', press({ scene: () => ({ arms: hold([0, 1.2, -0.3], { width: 0.75, elbow: [0, -1, 0] }), gear: [flat, barbell([0, 1.2, -0.3])] }) }), /^左右の手が、行き先に 1\d(\.\d)?cm 届かない（ずっと）$/);

// ---------- 関節の角度 ----------

finds('肘が伸びきる', u => ({ ...STILL, arms: armsDown({ bend: mix(40, 2, u) }) }), /^左右の肘が伸びきっている: 2度（6度まで。u=0\.\d+〜1。最大は u=1）$/);
finds('膝が逆に曲がる', u => ({ ...STILL, legs: { thigh: [0, -1, 0], bend: mix(20, -10, u) }, arms: armsDown(), touch: [{ part: 'foot', gear: '床' }] }), /^左右の膝が逆に曲がっている: 10度（4度まで。/, /^左右の足が、床に/);
finds('片方の肘だけ曲げすぎ', u => ({ ...STILL, arms: { L: armsDown(), R: { upper: [-0.17, -1, 0], bend: mix(10, 160, u), toward: [0, 0, 1], turn: 60 } } }), /^右の肘の曲げすぎ: 160度（155度まで。/);
finds('あごを引きすぎ', u => ({ ...STILL, neck: mix(0, 80, u), arms: armsDown() }), /^あごの引きすぎ: 80度（60度まで。/);
finds('腰を反りすぎ', u => ({ ...stand({ width: 0.3, bend: 20, spine: mix(0, -45, u), lean: mix(0, 22, u) }), arms: armsDown() }), /^背中の反りすぎ: 45度（35度まで。/);
finds('手首が折れる', u => ({ ...STILL, arms: { ...armsDown({ bend: 60 }), wrist: mix(0, 80, u) } }), /^左右の手首を手の甲の側へ折りすぎ: 80度（60度まで。/);
finds('膝がつま先より内へ入る', but((s, u) => ({ legs: { ...s.legs, knee: [mix(0.45, -0.7, u), 0.6, 1] } })), /^左右の膝が、つま先より内を向きすぎ: 3\d度（30度まで。/, /^左右の足の裏が内を向きすぎ/, /^左の太ももが、右の太ももに/);

// ---------- めり込み ----------

finds('バーが胸を通りぬける', press({ low: 0.1 }), /^胸・背中が、バーベルに [89]\.?\d?cm めり込む（u=0\.\d+〜1。最大は u=1）$/);
finds('腕が体を通りぬける', u => ({ ...STILL, arms: { upper: aim(mix(0, 20, u), 4), bend: 60, toward: [-1, 0, 0.6], turn: 90 } }), /^左右の(前腕|手)が、(お尻|腹・腰|胸・背中)に [\d.]+cm めり込む/);
finds('ダンベルが太ももに入る', u => ({ ...STILL, arms: armsDown({ out: 0, turn: mix(90, 10, u) }), gear: dumbbells }), /^左右の太ももが、同じ側のダンベルに [\d.]+cm めり込む/);
finds('重りが床に入る', () => ({ ...STILL, arms: armsDown(), gear: rig => [barbell([0, 0.175, 0.7]), ...dumbbells(rig)] }), '「バーベル」の握る所を、だれも握っていない', 'バーベルの重りが、床に 5cm めり込む（ずっと）');
finds('柱や枠が、体を通る・床に沈む（手前に来ると透ける部品も見る）', () => ({ ...STILL, arms: armsDown(), gear: [gear('枠', [strut([-0.5, 0.3, -0.02], [0.5, 0.3, -0.02], 0.05)]), gear('台の足', [strut([0.6, 0, -0.5], [0.6, 0, 0.5], 0.06)])] }), /^左右のすねが、枠に [\d.]+cm めり込む（ずっと）$/, '台の足が、床に 3cm めり込む（ずっと）');
finds('左右のダンベルがぶつかる', u => { const y = 1.15, h = (s, x) => ({ grip: [s * x, y, 0.35], thumb: [-s, 0, 0], elbow: [s, -1, -0.5] }), x = mix(0.3, 0.12, u); return { ...STILL, arms: { L: h(1, x), R: h(-1, x) }, gear: dumbbells }; }, /^右のダンベルが、左のダンベルに [\d.]+cm めり込む/);
finds('台が体を通る（握っていない器具）', but((s, u) => ({ gear: [...barAt(s), dumbbell([0, s.hips[1], s.hips[2] - mix(0.4, 0.1, u)], [1, 0, 0], '置いたダンベル')] })), /^お尻が、置いたダンベルに [\d.]+cm めり込む/, '「置いたダンベル」の握る所を、だれも握っていない');

// ---------- 体を預ける所・重心 ----------

finds('寝ているのに、touch がない', press({ touch: [] }), '「ベンチ」に体が触れるはずなのに、touch に書かれていない');
finds('touch の名前を間違えた', press({ touch: [...PRESS_TOUCH.slice(1), { part: 'hips', gear: 'ベンチ台' }] }), 'touch に書いた「ベンチ台」という器具が、この動きにない（器具: ベンチ・バーベル）');
finds('お尻がベンチから浮く', press({ scene: u => ({ legs: feet({ width: 0.56, z: 0.4, out: 22 }), hips: add(lying.hips, [0, 0.05 * u, 0]), lean: lying.lean - 7 * u }) }), /^お尻が、触れているはずのベンチから [345]\.?\d?cm 離れている（2cmまで。/);
finds('背もたれには触れているが、お尻が座面から浮いている', u => { const seat = bench({ back: 82, tilt: 0 }), body = sitOn(seat); return { ...body, hips: addScaled(body.hips, norm(seat.back.along), mix(0, 0.08, u)), arms: armsDown({ out: 25, bend: 40 }), legs: { thigh: aim(88), bend: 80 }, touch: [{ part: 'hips', gear: seat.name }, { part: 'back', gear: seat.name }], gear: [seat] }; }, /^お尻が、触れているはずのベンチから [67](\.\d)?cm 離れている（2cmまで。/);
finds('床についた手がすべる', crawl({ hands: 0.05 }), /^左右の手が、床の上で 5cm すべる（2cmまで。u=0\.\d+〜1。最大は u=1）$/);
finds('床についた膝がすべる', crawl({ knees: 0.05 }), /^左右の膝が、床の上で 5cm すべる（2cmまで。/);
finds('床にあおむけなのに、支えが書かれていない', () => ({ ...lieOnFloor(), arms: { upper: [0.6, 0, 1], bend: 20, toward: [0, 1, 0], turn: 0 }, legs: { thigh: aim(90), bend: 10 } }), '体があおむけに倒れているのに、touch');
finds('宙に浮いている', () => ({ hips: [0, 1.2, 0], legs: { thigh: [0, -1, 0], bend: 20 }, arms: armsDown() }), '体を支えるものがない');
finds('重いバーを、体から遠くに持つ', () => { const bar = [0, 1.3, 0.5]; return { ...STILL, arms: hold(bar, { width: 0.5, elbow: [1, -1, 0] }), gear: [barbell(bar)] }; }, /^重心が、足の裏から前へ \d+(\.\d)?cm 外れていて、立っていられない（器具は 65kg として）（ずっと）$/);
finds('お尻が後ろへ引けていない前かがみ', u => ({ ...stand({ width: 0.3, bend: 10, lean: mix(0, 70, u), hips: 0 }), arms: armsDown() }), /^重心が、足の裏から前へ/);
finds('横へ倒れる', u => { const s = STILL; return { ...s, hips: add(s.hips, [0.25 * u, -0.06 * u, 0]), arms: armsDown() }; }, /^重心が、足の裏から左へ/);

// ---------- 動き ----------

finds('8mm だけ飛ぶ', but((s, u) => { const d = u > 0.5 ? -0.008 : 0; return { hips: add(s.hips, [0, d, 0]), arms: { ...s.arms, grip: add(s.arms.grip, [0, d, 0]) }, gear: barAt(s, d) }; }), /^左右の手の動きが急に変わる（カクッとする）: 1\/60秒で、なめらかな動きから 0\.8cm ずれる（u=0\.5/, /^バーベルの動きが急に変わる/, /^頭の動きが急に変わる/);
finds('途中で折れ曲がる', u => squat(u < 0.5 ? u * 1.6 : 0.8 + (u - 0.5) * 0.4), /^頭の動きが急に変わる（カクッとする）/, /^バーベルの動きが急に変わる/);
finds('肘の向きが、途中で裏返る', u => ({ ...STILL, arms: { grip: [0.2, 1.15, mix(0.35, 0.36, u)], thumb: [-1, 0, 0], elbow: [0.05, 0, mix(1, -1, u)] } }), /^左右の肘が急に回る（向きが裏返る）: 1\/60秒で \d+度（u=0\.4\d〜0\.5\d。最大は u=0\.5）$/, /^左右の上腕を内へひねりすぎ/);
finds('体が、一瞬で動く', u => ({ ...STILL, hips: [0, 0.8, mix(0, 0.02, u)], arms: armsDown({ front: u > 0.5 ? 90 : 0 }) }), /^左右の手が急に回る|^左右の肩が急に回る|^左右の肘が急に回る/);
finds('ケーブルが、取っ手の動きに付いていかない・頭を通る', u => { const at = [0, mix(1.3, 1, u), 0.33]; return { ...STILL, arms: hold(at, { width: 0.4, elbow: [0.3, -1, -0.5] }), gear: [cableBar(at, 0.5), cable([0, 1.35, 0.33], [0, 1.62, 0]), pullUpBar(2.2)] }; }, /^ケーブルの端が、どこにもつながっていない（いちばん近い器具まで \d+(\.\d)?cm）/, /^頭が、ケーブルに [\d.]+cm めり込む/);
finds('器具だけが飛ぶ', but((s, u) => ({ gear: [...barAt(s), cable([0.8, 0, 1], [0.8, 1, 1]), step([0.9 + (u > 0.5 ? 0.05 : 0), 0.2, 0.9])] })), '台の動きが急に変わる（カクッとする・飛ぶ）', '「台」に体が触れるはずなのに');
test('見つける: 数にならない値。ほかの文は出さない', () => assert.deepEqual(say(but((s, u) => ({ hips: [0, u > 0.5 ? NaN : 0.9, 0] }))).map(l => l.replace(/u=.*?）/, 'u）')), ['姿勢か器具の位置が、数にならない（NaN。u）']));

// ---------- 文の書き方・見る速さ ----------

test('文: 離れた2つの所で起きたら、両方の u を書く', () => {
  const [line] = say(but((s, u) => ({ legs: feetAt(s, 0.03 * Math.abs(Math.cos(Math.PI * u)) ** 3, 0) })));
  assert.match(line, /^左右の足が、床から 3cm 浮いている（u=0〜0\.\d+、0\.\d+〜1。最大は u=/);
});
test('速さ: 行きと戻りの、速いほうで見る。ゆっくりなら何も言わない動きも、速ければ飛ぶ', () => {
  const swing = u => ({ ...STILL, arms: armsDown({ out: 14, front: mix(0, 80, u), bend: 20 }) }), at = (out, back) => say(swing, { out, hold: 0, back, rest: 0, work: 'out' });
  assert.deepEqual(at(1.4, 2), []); assert.deepEqual(at(2, 1.4), []);
  for (const fast of [at(0.15, 2), at(2, 0.15)]) assert.ok(fast.some(l => /急に|飛ぶ/.test(l)), fast.join('\n'));
});
test('左右: 鏡に映した動きなら、左右の言葉だけが入れかわる', () => {
  const one = side => say(u => { const down = armsDown(), bent = { upper: [side * 0.17, -1, 0], bend: mix(10, 160, u), toward: [0, 0, 1], turn: 60 }, still = { ...down, upper: [-side * 0.17, down.upper[1], 0] }; return { ...STILL, arms: side > 0 ? { L: bent, R: still } : { L: still, R: bent } }; });
  assert.deepEqual(one(1).map(l => l.replaceAll('左', '右')), one(-1)); assert.equal(one(1).length, 1);
});
