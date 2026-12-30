// 架空の4か月分の記録（tests/coach-data.mjs。18種目・44回）に、停滞の見分けと次の目標を当てて、おかしな提案がないかを見る
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exerciseDays, mainWeight } from '../src/coach/history.ts';
import { plateauReport } from '../src/coach/plateau.ts';
import { nextTarget } from '../src/coach/progression.ts';
import { exerciseTraits } from '../src/coach/traits.ts';
import { exercises, NOW, partsByName, workouts } from './coach-data.mjs';

const target = (list, ex, now, goal = 'muscle', chosen = false) => nextTarget(list, ex, partsByName.get(ex), goal, now, undefined, chosen);

test('データ: 18種目・44回・4か月', () => {
  assert.deepEqual([exercises.length, workouts.length], [18, 44]);
  assert.ok(new Date(workouts[43].date) > new Date(2026, 7, 27) && new Date(workouts[0].date) < NOW);
});

test('伸び・横ばい・低下の見分けと、理由', () => {
  const report = Object.fromEntries(plateauReport(workouts, NOW, partsByName).map(r => [r.exercise, r.reason ? `${r.status}:${r.reason}` : r.status]));
  assert.deepEqual(report, {
    ダンベルカール: 'decline:variation', ハンマーカール: 'decline:variation',
    ラットプルダウン: 'plateau:volume', 懸垂: 'plateau:volume', カーフレイズ: 'plateau:volume', トライセプスプレスダウン: 'plateau:volume',
    ダンベルショルダープレス: 'plateau:effort', カスタムロウ: 'plateau:variation',
    ベンチプレス: 'progress', バーベルスクワット: 'progress', チェストディップ: 'progress', ダンベルサイドレイズ: 'progress', クランチ: 'progress',
    シーテッドロウ: 'steady', レッグプレス: 'incomparable',
    レッグカール: 'insufficient', ヒップスラスト: 'insufficient', ダンベルフライ: 'insufficient',
  });
});

test('次の目標: 全種目', () => {
  const next = Object.fromEntries(exercises.map(ex => { const t = target(workouts, ex, NOW); return [ex, `${t.kg}×${t.reps}〜${t.repsHi} ${t.sets}セット ${t.change}`]; }));
  assert.deepEqual(next, {
    ベンチプレス: '62.5×9〜10 4セット same', ダンベルショルダープレス: '18×10〜12 3セット same', ダンベルサイドレイズ: '8×16〜17 3セット same',
    トライセプスプレスダウン: '25×14〜17 3セット same', チェストディップ: '0×10〜20 3セット same', ダンベルフライ: '12×10〜14 3セット down',
    ラットプルダウン: '50×6〜10 3セット up', シーテッドロウ: '52.5×6〜10 3セット up', 懸垂: '0×7〜20 3セット same',
    ダンベルカール: '8×15〜17 3セット down', ハンマーカール: '12×8〜14 3セット same', カスタムロウ: '30×11〜12 2セット same',
    バーベルスクワット: '90×8〜10 4セット same', レッグプレス: '160×7〜10 3セット same', レッグカール: '30×12〜14 3セット same',
    カーフレイズ: '40×16〜17 3セット same', クランチ: '0×20〜20 3セット same', ヒップスラスト: '52.5×10〜10 3セット down',
  });
});

test('どの時点で見ても、どの目的でも、おかしな提案をしない', () => {
  let seen = 0;
  for (let i = 0; i < workouts.length; i++) {
    const past = workouts.slice(i); // i 回前のトレーニングが終わった次の日と、20日後・40日後
    for (const later of [1, 20, 40]) {
      const last = new Date(past[0].date), now = new Date(last.getFullYear(), last.getMonth(), last.getDate() + later, 12);
      for (const r of plateauReport(past, now, partsByName)) {
        const label = `${now.toDateString()} ${JSON.stringify(r)}`;
        assert.ok([r.spanDays, r.recentBest, r.previousBest, r.topKg, r.slopePct].every(v => v === null || Number.isFinite(v)), label);
        assert.equal(r.status === 'plateau' || r.status === 'decline', r.headline !== null && r.detail !== null && r.advice !== null, label);
        assert.doesNotMatch(`${r.headline}${r.detail}${r.advice}`, /1RM|停滞|NaN|undefined|落と|軽く/, label);
      }
      for (const ex of exercises) for (const [goal, chosen] of [['muscle', false], ['muscle', true], ['strength', true], ['tone', true]]) {
        const t = target(past, ex, now, goal, chosen);
        const days = exerciseDays(past, ex);
        if (!days.length) { assert.equal(t, null); continue; }
        seen++;
        const kg = mainWeight(days[days.length - 1].working), { step } = exerciseTraits(ex, partsByName.get(ex), days);
        const label = `${now.toDateString()} ${ex} ${goal} ${kg} → ${JSON.stringify(t)}`;
        assert.ok(t.kg <= kg + step && (kg === 0 ? t.kg === 0 : t.kg >= Math.min(kg - step, kg * 0.9 - step) && t.kg > 0), `上げるのは1刻みまで。下げるのは10%か1刻みまで: ${label}`);
        assert.ok(Number.isInteger(t.reps) && t.reps >= 3 && t.reps <= t.repsHi && t.repsHi <= 20 && t.sets >= 2 && t.sets <= 5, label);
        assert.doesNotMatch(t.reason, /1RM|停滞|NaN|undefined|null|\.0\D/, label);
        assert.ok(t.reason.length <= 40, label);
      }
    }
  }
  assert.ok(seen > 5000, `${seen}通り`);
});
