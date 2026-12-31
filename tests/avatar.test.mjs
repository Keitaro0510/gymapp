// 3Dの体のデータと作り方（src/avatar/body.glb・tools/avatar/）のテスト。描画はブラウザでしか確かめられない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { REGIONS } from '../src/avatar/regions.ts';
import { MUSCLES } from '../src/muscles.ts';

const glb = readFileSync(new URL('../src/avatar/body.glb', import.meta.url));
const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));

test('体のデータ: 1MB以下の GLB で、筋肉・芯・皮ふの3つがある', () => {
  assert.equal(glb.toString('latin1', 0, 4), 'glTF');
  assert.equal(glb.readUInt32LE(8), glb.length);
  assert.ok(glb.length <= 1024 * 1024, `${glb.length} バイト`);
  assert.deepEqual(json.nodes.map(n => n.name).sort(), ['core', 'muscles', 'skin']);
  assert.equal(json.images, undefined, '画像は入れない');
  assert.ok(json.buffers.every(b => b.uri === undefined), '外のファイルを読まない');
});

test('体のデータ: 部位を光らせるための値が、どのメッシュにもある', () => {
  for (const mesh of json.meshes) {
    const names = Object.keys(mesh.primitives[0].attributes);
    for (const n of ['POSITION', 'NORMAL', '_REG', '_WGT']) assert.ok(names.includes(n), `${mesh.name}: ${n}`);
  }
});

test('体のデータ: 三角形は全身で15万まで（iPhone で滑らかに動かすため）', () => {
  const half = json.meshes.reduce((s, m) => s + json.accessors[m.primitives[0].indices].count / 3, 0);
  assert.ok(half * 2 <= 150000, `${half * 2} 三角形`);
});

test('部位の番号の並びが、データの作り方とアプリで同じ', () => {
  const parts = readFileSync(new URL('../tools/avatar/parts.py', import.meta.url), 'utf8');
  const list = /REGIONS\s*=\s*\[([^\]]+)\]/.exec(parts)?.[1].match(/[a-z_]+/g);
  assert.deepEqual([...list, 'erector'], REGIONS, '脊柱起立筋は、体のデータに番号がない。かならず最後');
  assert.deepEqual([...REGIONS].sort(), MUSCLES.map(m => m.id).sort(), '画面の一覧と、同じ部位がある');
});

test('出典の表示がある。作り方に、作った人の PC の場所を残さない', () => {
  const credits = readFileSync(new URL('../src/avatar/CREDITS.md', import.meta.url), 'utf8');
  assert.match(credits, /BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4\.0 International/);
  const dir = new URL('../tools/avatar/', import.meta.url);
  for (const name of readdirSync(dir)) assert.doesNotMatch(readFileSync(new URL(name, dir), 'utf8'), /\/(Users|private|home)\//, name);
});
