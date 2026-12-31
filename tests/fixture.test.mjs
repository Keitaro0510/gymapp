// 開発用の架空の記録と、偽の Supabase（src/dev/）が、本物と同じ形で動くか。画面のテストは、これを土台にする
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeSupabase } from '../src/dev/fake-supabase.ts';
import { FIXTURE_NOW, makeFixture } from '../src/dev/fixture.ts';
import { rowsToView } from '../src/gym-rows.ts';

const rows = makeFixture(new Date(FIXTURE_NOW));
const view = rowsToView(rows);
const get = (sv, path) => sv.handle({ method: 'GET', url: 'https://x.example' + path });
const apply = (sv, op) => sv.handle({ method: 'POST', url: 'https://x.example/rest/v1/rpc/apply_op', body: JSON.stringify({ op }) });

test('架空の記録: 18種目・45回・約4か月。いろいろな場合が入っている', () => {
  assert.equal(rows.gym_exercises.length, 18);
  assert.equal(view.workouts.length, 45);
  const days = (new Date(view.workouts[0].date) - new Date(view.workouts.at(-1).date)) / 86400_000;
  assert.ok(days > 100 && days < 130, `${days}日`);
  assert.ok(new Date(view.workouts[0].date) < new Date(FIXTURE_NOW), '今より先の記録はない');
  const kg = ex => view.workouts.flatMap(w => w.sets.filter(s => s.ex === ex).map(s => s.kg));
  assert.ok(kg('ベンチプレス')[0] > kg('ベンチプレス').at(-1) + 10, '伸びている');
  assert.deepEqual([...new Set(kg('シーテッドロウ'))], [45], '横ばい');
  assert.ok(kg('懸垂').length >= 8 && kg('懸垂').every(v => v === 0), '自重');
  assert.ok(kg('スカルクラッシャー').length > 0 && !view.exercises.includes('スカルクラッシャー'), '消した種目');
  assert.equal(view.partsByName.has('ケトルベルスイング'), false, '部位のない種目');
  assert.ok(rows.gym_sets.some(s => typeof s.rpe === 'string'), '文字の RPE');
  assert.ok(view.workouts.some(w => w.durationSec === null) && view.workouts.some(w => w.durationSec > 0));
});

test('読み込み: 順番・ページ分け・件数を、本物と同じ形で返す', () => {
  const sv = new FakeSupabase(rows);
  const res = get(sv, '/rest/v1/gym_sets?select=*&order=position.asc%2Cid.asc&offset=500&limit=500');
  assert.equal(res.json.length, rows.gym_sets.length - 500);
  assert.equal(res.headers['content-range'], `500-${rows.gym_sets.length - 1}/${rows.gym_sets.length}`);
  assert.deepEqual(get(sv, '/rest/v1/sync_state?select=epoch').json, []);
  assert.equal(get(sv, '/rest/v1/settings?select=*'), null, '知らない表は受けない');
});

test('保存: 当てはまれば全部、だめなら1つも保存しない。再送には同じ答え', () => {
  const sv = new FakeSupabase(rows);
  const w = { table: 'gym_workouts', action: 'insert', id: 'w1', row: { performed_at: FIXTURE_NOW, date: '2026-11-12', note: '', position: 99 } };
  const s = { table: 'gym_sets', action: 'insert', id: 's1', row: { workout_id: 'w1', exercise_id: rows.gym_exercises[0].id, kg: 60, reps: 8, rpe: null, note: '', position: 0 } };
  const res = apply(sv, { id: 'op1', epoch: 1, changes: [w, s] });
  assert.equal(res.json.status, 'applied');
  assert.deepEqual(res.json.rows.map(r => r.id), ['w1', 's1']);
  assert.equal(sv.tables.gym_workouts.length, 46);
  assert.deepEqual(apply(sv, { id: 'op1', epoch: 1, changes: [w, s] }).json, res.json);
  assert.equal(sv.tables.gym_workouts.length, 46, '二重に入らない');
  assert.equal(apply(sv, { id: 'op2', epoch: 1, changes: [{ ...s, id: 's2', row: { ...s.row, workout_id: 'ない' } }] }).status, 409);
  assert.equal(apply(sv, { id: 'op3', epoch: 1, changes: [{ ...w, id: 'w2', row: { ...w.row, x: 1 } }] }).status, 400);
  assert.equal(sv.tables.gym_workouts.length, 46);
});

test('競合: ほかの端末が変えた・もうある・同じ名前・番号が変わった', () => {
  const sv = new FakeSupabase(rows);
  const ex = rows.gym_exercises[0];
  sv.editElsewhere('gym_exercises', ex.id, { notes: '別の端末' });
  const update = { table: 'gym_exercises', action: 'update', id: ex.id, base: ex.updated_at, row: { notes: 'この端末' } };
  const res = apply(sv, { id: 'op1', epoch: 1, changes: [update] }).json;
  assert.equal(res.status, 'conflict');
  assert.deepEqual([res.conflicts[0].index, res.conflicts[0].reason, res.conflicts[0].server.notes], [1, 'changed', '別の端末']);
  const add = { table: 'gym_exercises', action: 'insert', id: 'new', row: { name: ex.name, position: 50 } };
  assert.equal(apply(sv, { id: 'op2', epoch: 1, changes: [add] }).json.conflicts[0].reason, 'duplicate');
  assert.equal(apply(sv, { id: 'op3', epoch: 1, changes: [{ ...add, id: ex.id }] }).json.conflicts[0].reason, 'exists');
  sv.epoch = 2;
  assert.deepEqual(apply(sv, { id: 'op4', epoch: 1, changes: [add] }).json, { status: 'stale_epoch', epoch: 2 });
  assert.deepEqual(get(sv, '/rest/v1/sync_state?select=epoch').json, [{ epoch: 2 }]);
});
