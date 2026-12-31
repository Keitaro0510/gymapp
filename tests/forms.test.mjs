// 種目のフォームの一覧と、種目の名前から動きを選ぶ所（src/forms/index.ts）のテスト
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PARTS } from '../src/muscles.ts';
import { SPOTS } from '../src/forms/light.ts';
import { FORM_LIST, chooseForm, formByName, formFor, loadMove } from '../src/forms/index.ts';
import { clock, stepOf } from '../src/forms/motion.ts';
import { ABS } from '../src/forms/list/abs.ts';
import { ARMS } from '../src/forms/list/arms.ts';
import { BACK } from '../src/forms/list/back.ts';
import { CHEST } from '../src/forms/list/chest.ts';
import { LEGS } from '../src/forms/list/legs.ts';
import { SHOULDERS } from '../src/forms/list/shoulders.ts';

const LISTS = { chest: CHEST, back: BACK, legs: LEGS, shoulders: SHOULDERS, arms: ARMS, abs: ABS };
const KEY = 'gym:form-by-ex';
let map;
beforeEach(() => {
  map = new Map();
  globalThis.localStorage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)); }, removeItem: k => { map.delete(k); } };
});

test('一覧: 名前は標準の種目で、部位のファイルと合っている。文の数と長さも決まりどおり', () => {
  assert.ok(FORM_LIST.length > 0);
  assert.equal(new Set(FORM_LIST.map(f => f.id)).size, FORM_LIST.length, 'id が重なっていない');
  for (const [part, list] of Object.entries(LISTS)) {
    for (const { id, label } of list) {
      const f = FORM_LIST.find(x => x.id === id);
      assert.ok(DEFAULT_PARTS[label], `${label} は、標準の種目の名前（src/muscles.ts の DEFAULT_PARTS）`);
      assert.equal(f.part, part, `${label} は src/forms/list/${part}.ts に置く`);
      assert.equal(f.primary, DEFAULT_PARTS[label].primary);
      assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
      assert.equal(f.cues.length, 3, `${label}: コツは3つ`);
      assert.ok(f.mistakes.length >= 1 && f.mistakes.length <= 2, `${label}: 間違いは1〜2つ`);
      for (const line of f.cues) assert.ok(line.length > 0 && line.length <= 17, `${label}: コツは17字まで（幅375の画面で、1行に収まる）「${line}」`);
      for (const line of f.cues.flatMap(c => c.match(/[^、]+、?/g))) assert.ok(line.length <= 14, `${label}: 「、」までは14字まで（せまい画面では「、」で折る。1行に入らないと、言葉の途中で折れる）「${line}」`);
      for (const line of f.mistakes) assert.ok(line.length > 0 && line.length <= 25, `${label}: 間違いは25字まで「${line}」`);
      for (const k of ['out', 'back']) assert.ok(f.tempo[k] >= 0.6 && f.tempo[k] <= 4, `${label}: ${k} の長さ`);
      for (const k of ['hold', 'rest']) assert.ok(f.tempo[k] >= 0 && f.tempo[k] <= 3, `${label}: ${k} の長さ`);
      assert.ok(Math.abs(f.view.yaw) <= 180 && f.view.pitch >= 0 && f.view.pitch <= 45 && f.view.zoom >= 0.7 && f.view.zoom <= 1.6, `${label}: 見る向き`);
    }
  }
});

test('光らせるコツ: 1回の動きの中で上から下へ進み、3つとも1度は光る。ふつうの速さで、0.5秒より短く光るコツはない', () => {
  assert.ok(FORM_LIST.length >= 39);
  for (const { label, cueAt, tempo } of FORM_LIST) {
    assert.equal(cueAt.length, 4, `${label}: 始め・行き・終わり・戻りの4つ`);
    for (const n of cueAt) assert.ok([0, 1, 2, 3].includes(n), `${label}: コツの番号は 1〜3（合うコツがない場面は 0）`);
    const on = cueAt.filter(n => n > 0);
    assert.deepEqual(on, [...on].sort(), `${label}: 1回の中で、光が上へもどらない（${cueAt}）`);
    assert.deepEqual([...new Set(on)], [1, 2, 3], `${label}: 3つとも光る（${cueAt}）`);
    const time = clock(tempo), seconds = [0, 0, 0, 0];
    for (let t = 0; t < time.period; t += 0.005) seconds[cueAt[stepOf(time.at(t))]] += 0.005;
    for (const n of [1, 2, 3]) assert.ok(seconds[n] > 0.5, `${label}: コツ${n}が光るのは ${seconds[n].toFixed(2)}秒だけ（ちらついて見える）`);
  }
});

test('光の当て方: その種目の部位だけに、決まった場所の名前で書く。片側を弱めても、もう片側は光る', () => {
  for (const { label, primary, secondary, light = {} } of FORM_LIST) for (const [muscle, { sides = [1, 1], spot }] of Object.entries(light)) {
    assert.ok([primary, ...secondary].includes(muscle), `${label}: ${muscle} は、この種目の部位ではない（書いても光らない）`);
    assert.ok(!spot || spot in SPOTS, `${label}: 場所の名前 ${spot} がない（src/forms/light.ts の SPOTS）`);
    assert.ok(Math.min(...sides) >= 0 && Math.max(...sides) >= 1 && Math.max(...sides) <= 2, `${label}: ${muscle} の左右の強さ ${sides}`);
  }
});

test('別の呼び方は、種目どうしでぶつからない', () => {
  const seen = new Map();
  for (const { id, label, aliases } of Object.values(LISTS).flat()) {
    for (const name of [label, ...aliases]) {
      const key = name.normalize('NFKC').toUpperCase().replace(/[\s・\-_/]/g, '');
      assert.ok(!seen.has(key), `「${name}」が ${seen.get(key)} と ${id} の両方にある`);
      seen.set(key, id);
      assert.equal(formFor(name), id, name);
    }
  }
});

test('名前から選ぶ: 書き方の違いは同じとみなし、知らない名前は null', () => {
  assert.equal(formFor('バーベルスクワット'), 'squat');
  assert.equal(formFor('バーベル・スクワット'), 'squat');
  assert.equal(formFor(' ﾊﾞｰﾍﾞﾙ スクワット '), 'squat');
  assert.equal(formFor('スクワット'), 'squat');
  // かっこの中の器具で、違う動きになる。まとめて外さず、1つずつ別名に書く
  assert.equal(formFor('ベンチプレス(バーベル)'), 'bench-press');
  assert.equal(formFor('ベンチプレス（ダンベル）'), 'dumbbell-bench-press');
  assert.equal(formFor('ベンチプレス（スミスマシン）'), null);
  for (const name of ['', 'ゴブレットスクワット', 'スクワットジャンプ', '自分で作った種目', 'constructor', '__proto__']) assert.equal(formFor(name), null, name);
});

test('自分で選んだ動きを端末に覚える。null で、名前から決める形にもどる', () => {
  chooseForm('ゴブレットスクワット', 'squat');
  assert.equal(formFor('ゴブレットスクワット'), 'squat');
  assert.equal(formByName('ゴブレットスクワット'), null); // 名前だけで決まる分は、変わらない
  assert.deepEqual(JSON.parse(map.get(KEY)), { 'ゴブレットスクワット': 'squat' });
  chooseForm('ゴブレットスクワット', null);
  assert.equal(formFor('ゴブレットスクワット'), null);
  assert.deepEqual(JSON.parse(map.get(KEY)), {});
});

test('端末の値が壊れている・もうない動きを指している・保存できないときも、名前で選べる', () => {
  for (const broken of ['{', 'null', '3', '"x"', '[]', '{"バーベルスクワット":5}', '{"バーベルスクワット":"no-such-form"}']) {
    map.set(KEY, broken);
    assert.equal(formFor('バーベルスクワット'), 'squat', broken);
  }
  globalThis.localStorage = { getItem() { throw new Error('使えない'); }, setItem() { throw new Error('使えない'); } };
  assert.equal(formFor('バーベルスクワット'), 'squat');
  assert.doesNotThrow(() => chooseForm('バーベルスクワット', 'squat'));
});

test('動きを読む: 種目の情報と、進み具合から体の置き方を返す関数', async () => {
  for (const { id } of FORM_LIST) {
    const move = await loadMove(id);
    assert.equal(move.info.id, id);
    assert.equal(typeof move.at, 'function');
    assert.equal(move.at(0).hips.length, 3);
  }
  await assert.rejects(loadMove('no-such-form'), /この動きはありません/);
});
