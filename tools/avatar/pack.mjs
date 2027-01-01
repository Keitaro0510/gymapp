// build.py の出力（右半身）を、量子化 + meshopt 圧縮の GLB にまとめる
import { Document, NodeIO, Logger } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { reorder, quantize, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import fs from 'node:fs';
const [,, src, out, rig] = process.argv;   // 4つ目に --rig を付けると、骨の番号と重みも入れる（フォーム用）
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const doc = new Document(); const buf = doc.createBuffer();
doc.getRoot().getAsset().copyright = 'BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International (modified)';
doc.getRoot().getAsset().generator = 'gltf-transform';
const scene = doc.createScene('body');
const rd = (n, T) => { const b = fs.readFileSync(`${src}/${n}`); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
let tris = 0, verts = 0;
for (const name of ['muscles', 'core', 'skin']) {
  const pos = rd(`${name}.pos`, Float32Array), idx = rd(`${name}.idx`, Uint32Array);
  // mm → m。前（元は -y）を +z に、上を +y に向ける
  const conv = (a, s) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i += 3) { o[i] = a[i] * s; o[i + 1] = a[i + 2] * s; o[i + 2] = -a[i + 1] * s; } return o; };
  const acc = (arr, type, norm = false) => doc.createAccessor().setArray(arr).setType(type).setNormalized(norm).setBuffer(buf);
  const p = doc.createPrimitive()
    .setAttribute('POSITION', acc(conv(pos, 0.001), 'VEC3'))
    .setAttribute('NORMAL', acc(conv(rd(`${name}.nrm`, Float32Array), 1), 'VEC3'))
    .setIndices(acc(pos.length / 3 < 65535 ? Uint16Array.from(idx) : idx, 'SCALAR'))
    .setAttribute('_REG', acc(rd(`${name}.reg`, Uint8Array), 'VEC4'))
    .setAttribute('_WGT', acc(rd(`${name}.wgt`, Uint8Array), 'VEC4', true));
  if (rig === '--rig') p.setAttribute('_JNT', acc(rd(`${name}.jnt`, Uint8Array), 'VEC4')).setAttribute('_BON', acc(rd(`${name}.wts`, Uint8Array), 'VEC4', true))
    .setAttribute('_GRT', acc(rd(`${name}.grt`, Int8Array), 'VEC4', true)).setAttribute('_GRB', acc(rd(`${name}.grb`, Int8Array), 'VEC4', true))
    .setAttribute('_FIX', acc(rd(`${name}.fix`, Int8Array), 'VEC4', true)).setAttribute('_FXN', acc(rd(`${name}.fxn`, Int8Array), 'VEC4', true));
  if (name === 'muscles') p.setAttribute('_FIB', acc(rd(`${name}.fib`, Int16Array), 'VEC2'));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(p)));
  tris += idx.length / 3; verts += pos.length / 3;
}
await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ pattern: /^(POSITION|NORMAL)$/, quantizePosition: 14, quantizeNormal: 10 }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
await io.write(out, doc);
console.log('half tris', tris, 'verts', verts, '→ 全身', tris * 2, '; GLB', fs.statSync(out).size, 'bytes');
