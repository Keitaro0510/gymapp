// 脊柱起立筋の光る場所（src/avatar/spine.ts）のテスト。体のデータには番号がなく、休めの姿勢の場所から計算する
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { REGIONS } from '../src/avatar/regions.ts';
import { SPINE_CENTER, spineAt } from '../src/avatar/spine.ts';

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
