// 部位を増やしたときに、入れ忘れやすい所。型の検査では出ない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_PARTS, MUSCLES } from '../src/muscles.ts';
import { STILL } from '../src/avatar/still/data.ts';
import { facing } from '../src/screens/today/view.ts';
import { bodySide } from '../src/screens/log/log-core.ts';
import { sideOf } from '../src/screens/recap/scenes.ts';
import { partStatuses } from '../src/coach/parts.ts';
import { muscleRecovery } from '../src/coach/recovery.ts';
import { NOW, daysAgo, times } from './sample-log.mjs';

test('どの部位も、絵で広く見える向きから見せる（今日・記録・ふり返り）', () => {
  for (const { id } of MUSCLES) {
    const area = side => STILL[side].muscles[id]?.area ?? 0, wide = area('back') > area('front') ? 'back' : 'front';
    assert.deepEqual([facing([{ muscle: id }]), bodySide({ [id]: 1 }), sideOf(id)], [wide, wide, wide], id);
  }
});

test('ふり返りの終わりに、どの部位もともる', () => {
  const code = readFileSync(new URL('../src/screens/recap/replay.tsx', import.meta.url), 'utf8');
  const rise = /const RISE[^=]*= \[([\s\S]*?)\n\];/.exec(code)?.[1].match(/[a-z_]+/g);
  assert.deepEqual(rise?.sort(), MUSCLES.map(m => m.id).sort());
});

test('デッドリフトは脊柱起立筋、肩のプレスはどれも肩の中部を、補助にふくむ', () => {
  assert.equal(DEFAULT_PARTS['デッドリフト'].secondary[0], 'erector', 'フォームの題の下に名前が出るのは、2つ目まで');
  assert.deepEqual(DEFAULT_PARTS['スミスショルダープレス'], DEFAULT_PARTS['ダンベルショルダープレス'], '同じ動き');
  assert.ok(DEFAULT_PARTS['オーバーヘッドプレス'].secondary.includes('delt_side'));
});

test('デッドリフトのあと脊柱起立筋が回復中でも、背中の日のすすめ方は変わらない', () => {
  const log = [{ date: new Date(NOW.getTime() - 25 * 3600e3).toISOString(), sets: times(4, 'デッドリフト', 100, 5) }, daysAgo(6, times(4, 'ラットプルダウン'))];
  const back = parts => partStatuses(log, parts, muscleRecovery(log, parts, NOW), NOW).find(p => p.id === 'back');
  const now = new Map(Object.entries(DEFAULT_PARTS)), { primary, secondary } = now.get('デッドリフト'), before = new Map([...now, ['デッドリフト', { primary, secondary: secondary.filter(m => m !== 'erector') }]]);
  assert.equal(muscleRecovery(log, now, NOW).find(r => r.muscle === 'erector').hoursLeft, 47);
  assert.deepEqual(back(now), back(before));
  assert.equal(back(now).rested, true);
});
