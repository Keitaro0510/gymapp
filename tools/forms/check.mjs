// 種目の動きを、数で確かめる（src/forms/check.ts）。問題があれば、終了コード 1
//   node tools/forms/check.mjs                              # 全部の種目の、問題の文
//   node tools/forms/check.mjs squat                        # 問題の文と、姿勢の表（解説の数字と見くらべる）
//   node tools/forms/check.mjs src/forms/moves/squat.ts     # ファイルで渡す（一覧 list/ に足す前の下書き）
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { anglesOf } from '../../src/forms/angles.ts';
import { checkMove } from '../../src/forms/check.ts';
import { FORM_LIST, loadMove } from '../../src/forms/index.ts';
import { poseAt } from '../../src/forms/motion.ts';

/** 下書きには時間の割りふりがないので、ふつうの速さで見る */
const DRAFT = { out: 1.3, hold: 0.25, back: 1.3, rest: 0.4, work: 'out' };
const load = async id => (id.endsWith('.ts') ? { info: { id: basename(id, '.ts'), label: '下書き', tempo: DRAFT }, at: (await import(pathToFileURL(resolve(id)).href)).at } : loadMove(id));

/** 端末での幅（漢字・かな・全角の記号は2つ分） */
const wide = s => [...s].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e7f ? 2 : 1), 0);
const left = (s, n) => s + ' '.repeat(Math.max(0, n - wide(s))), right = (s, n) => ' '.repeat(Math.max(0, n - wide(s))) + s;
const round = x => String(Math.round(x) || 0);
/** 左右で同じなら1つ、違えば「左/右」 */
const both = (l, r) => (Math.abs(l - r) < 1.5 ? round(l) : `${round(l)}/${round(r)}`);

function table(at) {
  const us = [0, 0.5, 1], seen = us.map(u => { const { rig } = poseAt(at, u); return { rig, a: anglesOf(rig) }; });
  const row = (label, cell) => console.log(`  ${left(label, 52)}${seen.map(s => right(cell(s), 12)).join('')}`);
  const arm = (label, pick) => row(label, ({ a }) => both(pick(a.arm.L), pick(a.arm.R))), leg = (label, pick) => row(label, ({ a }) => both(pick(a.leg.L), pick(a.leg.R)));
  console.log(`\n  ${left('姿勢（度。左右で違うときは 左/右）', 52)}${['始め u=0', '途中 u=0.5', '終わり u=1'].map(s => right(s, 12)).join('')}`);
  leg('膝の曲げ（0 = まっすぐ。内側の角は 180 から引く）', a => a.knee);
  leg('股関節の曲げ（骨盤と太もも。0 = まっすぐ）', a => a.hip);
  leg('足首の曲げ（0 = すねと足が直角、＋ですねが前）', a => a.ankle);
  row('胴の傾き（0 = 立つ、90 = うつ伏せ、−90 = あおむけ）', ({ a }) => round(a.trunk.lean));
  row('背中（＋で丸まる、−で反る）', ({ a }) => round(a.trunk.spine));
  arm('肩: 上腕と胴の角度（0 = 体の横、90 = 肩の高さ）', a => a.raise);
  arm('肩: 上腕が体の面より後ろ（＋）・前（−）', a => a.behind);
  arm('肘の曲げ（0 = まっすぐ）', a => a.elbow);
  arm('手首の反り（＋で手の甲の側）', a => a.wrist);
  arm('前腕（0 = 手のひら上、90 = 縦、180 = 下）', a => a.turn);
  row('手の幅（握りの中心どうし、cm）', ({ rig }) => round(Math.hypot(...rig.arm.L.grip.map((x, k) => x - rig.arm.R.grip[k])) * 100));
  row('握りの高さ（床から、cm）', ({ rig }) => both(rig.arm.L.grip[1] * 100, rig.arm.R.grip[1] * 100));
  row('握りの前後（＋で前、cm）', ({ rig }) => both(rig.arm.L.grip[2] * 100, rig.arm.R.grip[2] * 100));
  const path = Array.from({ length: 41 }, (_, k) => poseAt(at, k / 40).rig.arm.L.grip), range = k => { const v = path.map(p => p[k] * 100); return (Math.max(...v) - Math.min(...v)).toFixed(1); };
  console.log(`  握りの道すじ（左手）: 上下 ${range(1)}cm・前後 ${range(2)}cm・左右 ${range(0)}cm\n`);
}

const ids = process.argv.slice(2);
let bad = 0;
for (const id of ids.length ? ids : FORM_LIST.map(f => f.id)) {
  const move = await load(id), problems = checkMove(move);
  bad += problems.length ? 1 : 0;
  console.log(`${problems.length ? '×' : '○'} ${move.info.label}（${move.info.id}）${problems.length ? `: ${problems.length}件` : ''}`);
  for (const p of problems) console.log(`    ${p}`);
  if (ids.length) table(move.at);
}
if (!ids.length) console.log(`\n${FORM_LIST.length}種目のうち、${bad ? `${bad}種目に問題がある` : '問題のある種目はない'}`);
process.exitCode = bad ? 1 : 0;
