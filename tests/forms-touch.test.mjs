// フォームの体に触れたとき（2回押すともどる・触れている間の印）と、棒をなぞったときに光るコツの順のテスト。
// 描く所（src/avatar/stage.ts・body.ts）だけを仮のものに替えて、本物の player.ts と form-stage.ts を動かす（GPU はいらない）
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BufferGeometry, Group, PerspectiveCamera, Scene } from 'three';
import { FORM_LIST, loadMove } from '../src/forms/index.ts';

const FAKES = {
  './stage.ts': 'export const createStage = (...a) => globalThis.fakeDrawing.createStage(...a);',
  './body.ts': 'export const readParts = async () => globalThis.fakeDrawing.parts(); export const createBody = () => globalThis.fakeDrawing.createBody();',
};
registerHooks({
  resolve(name, context, next) {
    const fake = context.parentURL?.endsWith('/src/avatar/form-stage.ts') && FAKES[name];
    return fake ? { url: `data:text/javascript,${encodeURIComponent(fake)}`, shortCircuit: true } : next(name, context);
  },
});
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} };

let stage; // いちばんあとに作った、仮の舞台
globalThis.fakeDrawing = {
  parts: () => ({ skin: new BufferGeometry() }),
  createBody: () => ({ object: new Group(), hottest: 0, uniforms: {}, glowOnly() {}, setLevels() {}, aim() {}, step: () => false, dispose() {} }),
  createStage(box, options) {
    const heard = new Map(), camera = new PerspectiveCamera(20, box.clientWidth / box.clientHeight, 0.5, 20);
    const canvas = {
      style: {}, setPointerCapture() {}, getBoundingClientRect: () => box.getBoundingClientRect(),
      addEventListener(type, f) { heard.set(type, f); }, removeEventListener(type) { heard.delete(type); },
    };
    stage = {
      canvas, camera, scene: new Scene(), renderer: null, size: { width: box.clientWidth, height: box.clientHeight }, frames: 0,
      setBody() {}, invalidate() {}, draw() {}, resize() {}, pause() {}, resume() {}, dispose() {},
      touch(type, e) { heard.get(type)?.({ type, ...e }); }, step(seconds) { options.frame(seconds, 0); },
    };
    return stage;
  },
};
const { createPlayer } = await import('../src/forms/player.ts');

/** 390×844 の画面と同じ大きさで、本物の player を作る（絵は 390×515、体を見せる所は 123〜445） */
async function show(id) {
  const rect = (top, bottom) => ({ left: 0, right: 390, top, bottom, width: 390, height: bottom - top }), marks = new Set(), steps = [];
  const box = {
    isConnected: true, clientWidth: 390, clientHeight: 515, style: { setProperty() {} }, getBoundingClientRect: () => rect(0, 515),
    toggleAttribute(name, on) { if (on) marks.add(name); else marks.delete(name); },
  };
  const player = await createPlayer(box, await loadMove(id), {
    room: { clientHeight: 322, offsetTop: 123, getBoundingClientRect: () => rect(123, 445) }, reducedMotion: false, onLost() { assert.fail('3D の体を作れなかった'); },
    onBeat(u, effort, step) { if (steps.at(-1) !== step) steps.push(step); },
  });
  let now = 1000;
  const finger = (type, id, x, y, more) => stage.touch(type, { pointerId: id, isPrimary: id === 1, pointerType: 'touch', button: type === 'pointermove' ? -1 : 0, clientX: x, clientY: y, timeStamp: now, ...more });
  const me = {
    player, steps, held: () => marks.has('data-held'), zoom: () => stage.camera.zoom,
    wait(ms) { for (const end = now + ms; now < end;) { now += 1000 / 60; stage.step(1 / 60); } },
    down: (x, y, id = 1, more = {}) => finger('pointerdown', id, x, y, more), move: (x, y, id = 1, more = {}) => finger('pointermove', id, x, y, more), up: (x, y, id = 1, more = {}) => finger('pointerup', id, x, y, more),
    tap(x, y, ms = 60) { me.down(x, y); me.wait(ms); me.up(x, y); },
    /** 2本の指で、いっぱいに広げて離す */
    widen() { me.down(150, 280); me.down(240, 280, 2); for (let i = 1; i <= 20; i++) { me.wait(16); me.move(150 - i * 5, 280); me.move(240 + i * 5, 280, 2); } me.up(50, 280); me.up(340, 280, 2); me.wait(600); },
  };
  player.enter(); me.wait(2500);
  return me;
}

test('2回続けて押すと、初めの見え方にもどる。間があく・離れた所・なぞる・長く押す・2本の指では、もどらない', async () => {
  const WAYS = [
    ['2回続けて押す', true, s => { s.tap(200, 300); s.wait(120); s.tap(200, 300); }],
    ['間があく', false, s => { s.tap(200, 300); s.wait(500); s.tap(200, 300); }],
    ['離れた所を押す', false, s => { s.tap(200, 300); s.wait(120); s.tap(270, 300); }],
    ['2回めをなぞる', false, s => { s.tap(200, 300); s.wait(120); s.down(200, 300); s.wait(30); s.move(230, 300); s.wait(30); s.up(230, 300); }],
    ['1回めを長く押す', false, s => { s.tap(200, 300, 400); s.wait(120); s.tap(200, 300); }],
    ['2本の指で、いっしょに2回', false, s => { for (let i = 0; i < 2; i++) { s.down(180, 300); s.down(220, 300, 2); s.wait(60); s.up(180, 300); s.up(220, 300, 2); s.wait(120); } }],
  ];
  for (const [name, back, touch] of WAYS) {
    const s = await show('bench-press');
    s.widen();
    assert.ok(s.zoom() > 2, `広げた: ${s.zoom()}倍`);
    touch(s); s.wait(2500);
    assert.equal(s.zoom() < 1.001, back, `${name}: ${s.zoom()}倍`);
  }
});

test('体に触れている間だけ、印が付く（操作の帯に、指を渡さない）。指が全部離れるか、途中で消えると、なくなる', async () => {
  const s = await show('bench-press');
  assert.equal(s.held(), false);
  s.down(150, 280); s.down(240, 280, 2); assert.equal(s.held(), true);
  s.up(150, 280); assert.equal(s.held(), true, '1本残っている');
  s.up(240, 280, 2); assert.equal(s.held(), false, '全部離れた');
  s.down(150, 280); s.down(300, 300, 9, { pointerType: 'mouse', isPrimary: true, button: 2 }); s.up(150, 280);
  assert.equal(s.held(), false, '触れている間に、マウスの右を押した');
  s.down(150, 280); s.player.dispose(); assert.equal(s.held(), false, '触れたまま、画面が消えた');
});

test('棒を、始めからゆっくり右へなぞり、左へもどすと、コツは「始め・行き・終わり・戻り・始め」の順に1度ずつ光る（標準の全部の種目）', async () => {
  for (const { id, label } of FORM_LIST) {
    const s = await show(id);
    s.steps.length = 0;
    /** 1コマに 0.4% ずつ（画面で、1秒に40px くらい）。棒は、端の3% を端にそろえる（form-body.tsx） */
    const slide = (from, to) => { for (let u = from; from < to ? u <= to : u >= to; u += from < to ? 0.004 : -0.004) { s.player.seek(u < 0.03 ? 0 : u > 0.97 ? 1 : u); s.wait(16); } };
    s.player.seek(0); s.wait(300);
    for (let round = 0; round < 2; round++) { slide(0, 1); s.wait(200); slide(1, 0); s.wait(200); }
    assert.deepEqual(s.steps, [0, 1, 2, 3, 0, 1, 2, 3, 0], label);
  }
});
