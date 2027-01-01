// 脊柱起立筋の光る場所（src/avatar/spine.ts）のテスト。体のデータには番号がなく、休めの姿勢の場所から計算する
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { REGIONS } from '../src/avatar/regions.ts';
import { SPINE_CENTER, opensSpine, spineAt } from '../src/avatar/spine.ts';

test('3Dの体は、部位の番号と数を regions.ts から取る。画面の並びや、決め打ちの数を使うと、エラーも出ずに、別の部位が光るか、光らない', () => {
  const code = readFileSync(new URL('../src/avatar/body.ts', import.meta.url), 'utf8');
  assert.match(code, /import \{ REGIONS \} from '\.\/regions\.ts';/);
  assert.match(code, /const N = REGIONS\.length\b/);
  assert.doesNotMatch(code, /\bMUSCLES\b/);
});

test('脊柱起立筋: 光るのは、背骨の両わきの縦の2本だけ。真ん中の溝・脇腹・お腹の側・お尻・首は光らない', () => {
  for (const x of [-0.03, 0.03]) for (const y of [0.95, 1.0, 1.05, 1.1, 1.15]) assert.ok(spineAt(x, y, 0.005) > 0.85, `${x} ${y}`);
  for (const [what, x, y, z] of [['溝', 0, 1.05, 0.015], ['脇腹', -0.09, 1.02, 0.02], ['お腹', -0.03, 1.02, 0.18], ['お尻', -0.08, 0.86, -0.02], ['首', -0.03, 1.42, -0.01]]) assert.ok(spineAt(x, y, z) < 0.01, what);
  assert.equal(spineAt(-0.03, 1.08, 0.01), spineAt(0.03, 1.08, 0.01), '左右で同じ');
  assert.ok(spineAt(...SPINE_CENTER) > 0.99, '光の真ん中は、筋の上');
});

// 押した所で、どちらを開くか。場所と、もとの部位の見え方（濃さ 1 のときの明るさ・いまの濃さ）は、体のデータで測った値
const TRAP = { at: { x: 0.016, y: 1.2, z: -0.009 }, bright: 0.95 }, LAT = { at: { x: 0.047, y: 1.048, z: 0.003 }, bright: 0.6 };
const WHITE = [{ at: { x: 0.016, y: 0.955, z: 0.021 }, bright: 0.17 }, { at: { x: 0.063, y: 0.952, z: 0.023 }, bright: 0.26 }, { at: { x: 0, y: 0.857, z: -0.003 }, bright: 0 }];   // 腰の筋肉のない白い膜: 真ん中・端・仙骨の下の端
const RING = { at: { x: 0.0245, y: 1.0746, z: 0.004 }, bright: 0.36 };   // 脊柱起立筋の引き出し線の先
const opens = (spot, own, spine, recovery = false) => opensSpine(spot.at, { bright: spot.bright, level: own }, { bright: 1.1, level: spine }, recovery);

test('押した所: 光っているほうを開く。記録のない脊柱起立筋は、光っている広背筋・僧帽筋の上では開かない', () => {
  assert.equal(opens(TRAP, 0.81, 0), false); assert.equal(opens(LAT, 1, 0), false);
  assert.equal(opens(LAT, 1, 0.3), false, '両方光っていれば、強いほう');
  for (const spot of [RING, { at: { x: 0.03, y: 1.12, z: 0 }, bright: 0.45 }]) assert.equal(opens(spot, 0.5, 0.5), true, 'デッドリフトのあとの、赤い2本の帯の上');
  for (const spot of WHITE) assert.equal(opens(spot, 1, 0), true, '広背筋が光っていても、白い膜には届いていない');
});

test('押した所: どちらも光っていなければ、僧帽筋の下の先より上はもとの部位、その下の背骨の両わきと白い膜は脊柱起立筋', () => {
  assert.equal(opens(TRAP, 0, 0), false); assert.equal(opens(LAT, 0, 0), true);
  for (const spot of WHITE) assert.equal(opens(spot, 0, 0), true);
  for (const [what, x, y, z, bright] of [['お尻', 0.057, 0.876, 0, 0.34], ['お尻の割れ目', 0, 0.82, 0, 0.4], ['脇腹', 0.095, 0.956, 0.05, 0.22], ['広背筋の外側', 0.094, 1.05, 0.03, 0.9], ['へそ', 0, 0.98, 0.13, 0.1]]) assert.equal(opens({ at: { x, y, z }, bright }, 0, 0), false, what);
});

test('押した所: 回復の色は、脊柱起立筋の所だけ塗りかえて描くので、差が見えれば脊柱起立筋。同じ色なら、場所で決める', () => {
  for (const spot of [TRAP, LAT, RING]) { assert.equal(opens(spot, 1, 0.5, true), true, '背骨の両わきだけ暗い'); assert.equal(opens(spot, 0.2, 0.9, true), true, '背骨の両わきだけ明るい'); }
  assert.equal(opens(TRAP, 0.22, 0, true), false); assert.equal(opens(LAT, 0.22, 0.22, true), true); assert.equal(opens(RING, 0.4, 0.4, true), true, '引き出し線の先は、いつもその部位');
});

for (const name of ['body', 'form-body']) {
  test(`脊柱起立筋: ${name}.glb に、上をおおう面がある。番号は、ほかの部位のぶんだけ`, async () => {
    await MeshoptDecoder.ready;
    const glb = readFileSync(new URL(`../src/avatar/${name}.glb`, import.meta.url)), json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')), bin = glb.subarray(28 + glb.readUInt32LE(12));
    const read = (accessor, Type, size) => {
      const { bufferView, byteOffset = 0, count } = json.accessors[accessor], z = json.bufferViews[bufferView].extensions.EXT_meshopt_compression, from = z.byteOffset ?? 0, out = new Uint8Array(z.count * z.byteStride);
      MeshoptDecoder.decodeGltfBuffer(out, z.count, z.byteStride, bin.subarray(from, from + z.byteLength), z.mode, z.filter);
      return Array.from({ length: count }, (_, i) => new Type(out.buffer, i * z.byteStride + byteOffset, size));
    };
    for (const { name: part, mesh, scale, translation } of json.nodes) {
      const at = json.meshes[mesh].primitives[0].attributes, region = read(at._REG, Uint8Array, 4);
      assert.ok(region.every(r => r[0] < REGIONS.length - 1 && r[1] < REGIONS.length - 1), `${part}: 番号`);
      const p = read(at.POSITION, Int16Array, 3).map(v => [...v].map((c, k) => c / 32767 * scale[k] + translation[k])), n = read(at.NORMAL, Int16Array, 3);
      const over = p.filter((v, i) => spineAt(...v) > 0.6 && n[i][2] < -16384).length;
      if (part !== 'core') assert.ok(over >= (part === 'muscles' ? 200 : 40), `${part}: 後ろを向いた、光る点が ${over} 個`);
    }
  });
}
