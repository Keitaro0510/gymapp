// 偽の Supabase（メモリの中だけ）。画面のテスト（tests/screens/）と、開発用の画面（demo.html）が使う。公開するファイルには入らない。
// 返す形・断り方は、本物（maney-app の supabase/migrations の apply_op と、PostgREST の読み込み）に合わせる
import type { Change, Conflict, Row, Rows } from '../data.ts';

export const FAKE_USER = {
  id: '11111111-1111-4111-8111-111111111111', email: 'user@example.com', aud: 'authenticated', role: 'authenticated',
  app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
};

const COLUMNS: Readonly<Record<string, readonly string[]>> = {
  gym_exercises: ['name', 'position', 'deleted_at', 'primary_muscle', 'secondary_muscles', 'notes', 'video_url'],
  gym_workouts: ['performed_at', 'date', 'note', 'position', 'duration_sec'],
  gym_sets: ['workout_id', 'exercise_id', 'kg', 'reps', 'rpe', 'note', 'position'],
};
const DEFAULTS: Readonly<Record<string, Record<string, unknown>>> = {
  gym_exercises: { deleted_at: null, primary_muscle: null, secondary_muscles: [], notes: '', video_url: null },
  gym_workouts: { note: '', duration_sec: null },
  gym_sets: { rpe: null, note: '' },
};
/** 部位の一覧。本物の DB の check と同じ（src/muscles.ts からは読まない。アプリだけ増やして、DB に足し忘れたときに、テストが落ちるように） */
const MUSCLES: readonly unknown[] = [
  'chest', 'delt_front', 'delt_side', 'delt_rear', 'lats', 'upper_back', 'erector', 'biceps', 'triceps', 'forearm', 'abs', 'glutes', 'quads', 'hamstrings', 'calves'];
/** 本物の Supabase が1回に返す件数の上限 */
const MAX_ROWS = 1000;

export interface FakeRequest { method: string; url: string; body?: string | null }
export interface FakeResponse { status: number; json?: unknown; headers: Record<string, string> }

interface FakeOp { id: string; epoch: number; changes: Change[] }

class Refused extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}
const bad = (message: string): Refused => new Refused('22023', message);

const base64url = (o: unknown): string => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** ログイン済みの状態（端末の money-app-auth に入っている形）。expiresAt は期限（秒） */
export function fakeSession(expiresAt: number): Record<string, unknown> {
  const token = `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({ sub: FAKE_USER.id, exp: expiresAt, role: 'authenticated' })}.fake`;
  return { access_token: token, refresh_token: 'fake-refresh', token_type: 'bearer', expires_in: 3600, expires_at: expiresAt, user: FAKE_USER };
}

export class FakeSupabase {
  tables: Rows;
  epoch = 1;
  /** true の間は、通信できない（呼んだ側が、通信の失敗にする） */
  offline = false;
  /** 届いた操作（断ったものも含む） */
  ops: FakeOp[] = [];
  /** 次の apply_op を、この理由で断る（例: { code: '23514', message: '…' }）。1回で消える */
  refuseNext: { code: string; message: string } | null = null;
  private applied = new Map<string, unknown>();
  private clock = Date.parse('2026-11-01T00:00:00Z');
  private now: () => number;

  constructor(tables: Rows, now: () => number = Date.now) {
    this.tables = { gym_exercises: [], gym_workouts: [], gym_sets: [], ...structuredClone(tables) };
    this.now = now;
  }

  /** 別の端末が行を変えたことにする（更新の時刻も変わる） */
  editElsewhere(table: string, id: string, row: Record<string, unknown>): void {
    this.tables[table] = (this.tables[table] ?? []).map(r => (r.id === id ? { ...r, ...row, updated_at: this.stamp() } : r));
  }

  /** 1つの通信に答える。知らない通信は null（呼んだ側で失敗にする） */
  handle({ method, url, body }: FakeRequest): FakeResponse | null {
    const { pathname, searchParams } = new URL(url);
    const cors = {
      'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*',
      'access-control-expose-headers': 'Content-Range, sb-request-id', 'content-type': 'application/json; charset=utf-8',
    };
    const reply = (json: unknown, status = 200, headers = {}): FakeResponse => ({ status, json, headers: { ...cors, ...headers } });
    if (method === 'OPTIONS') return { status: 204, headers: cors };

    if (pathname === '/auth/v1/user') return reply(FAKE_USER);
    if (pathname === '/auth/v1/.well-known/jwks.json') return reply({ keys: [] });
    if (pathname === '/auth/v1/token' && searchParams.get('grant_type') === 'refresh_token') return reply(fakeSession(Math.floor(this.now() / 1000) + 3600));

    if (method === 'GET' && pathname === '/rest/v1/sync_state') return reply(this.epoch === 1 ? [] : [{ epoch: this.epoch }]);
    const table = /^\/rest\/v1\/(gym_[a-z]+)$/.exec(pathname)?.[1];
    // 週の講評の表は、本番にまだない（2026年12月）。this.tables.gym_reviews を入れると、ある場合を試せる
    if (method === 'GET' && table === 'gym_reviews' && !this.tables.gym_reviews)
      return reply({ code: 'PGRST205', details: null, hint: null, message: "Could not find the table 'public.gym_reviews' in the schema cache" }, 404);
    if (method === 'GET' && table && this.tables[table]) {
      const order = (searchParams.get('order') ?? 'id.asc').split(',').map(o => o.split('.')[0] ?? 'id');
      const rows = [...this.tables[table]].sort((a, b) => order.reduce((d, k) => d || compare(a[k], b[k]), 0));
      const from = Number(searchParams.get('offset') ?? 0);
      const page = rows.slice(from, from + Math.min(MAX_ROWS, Number(searchParams.get('limit') ?? MAX_ROWS)));
      return reply(page, 200, { 'content-range': `${page.length ? `${from}-${from + page.length - 1}` : '*'}/${rows.length}` });
    }
    if (method === 'POST' && pathname === '/rest/v1/rpc/apply_op') {
      try {
        return reply(this.applyOp((JSON.parse(body ?? '{}') as { op: FakeOp }).op));
      } catch (e) {
        if (!(e instanceof Refused)) throw e;
        return reply({ code: e.code, message: e.message, details: null, hint: null }, e.code === '23503' ? 409 : 400);
      }
    }
    return null;
  }

  /** 1回の操作。すべて保存するか、何も保存しないか */
  applyOp(op: FakeOp): unknown {
    this.ops.push(structuredClone(op));
    if (this.refuseNext) { const { code, message } = this.refuseNext; this.refuseNext = null; throw new Refused(code, message); }
    if (!op?.id || !Number.isInteger(op.epoch) || !Array.isArray(op.changes)) throw bad('操作の形が正しくありません');
    if (op.changes.length < 1 || op.changes.length > 500) throw bad('1つの操作の変更は1〜500件にしてください');
    if (op.epoch !== this.epoch) return { status: 'stale_epoch', epoch: this.epoch };
    const before = this.applied.get(op.id);
    if (before) return before; // 再送

    const conflicts: Conflict[] = [];
    const seen = new Set<string>();
    op.changes.forEach((c, i) => {
      const index = i + 1;
      const columns = COLUMNS[c.table];
      if (!columns) throw bad(`変更 ${index}: テーブル ${c.table} には保存できません`);
      if (!c.id) throw bad(`変更 ${index}: 行の id がありません`);
      if (c.action !== 'insert' && !c.base) throw bad(`変更 ${index}: base（読み込んだときの updated_at）がありません`);
      if (seen.has(c.table + c.id)) throw bad(`変更 ${index}: 同じ行を1つの操作で2回変えています`);
      seen.add(c.table + c.id);
      const unknown = c.action === 'delete' ? [] : Object.keys(c.row ?? {}).filter(k => !columns.includes(k));
      if (unknown.length) throw bad(`変更 ${index}: ${c.table} に列 ${unknown.join(', ')} はありません`);
      const server = this.tables[c.table]?.find(r => r.id === c.id) ?? null;
      const conflict = (reason: string): void => { conflicts.push({ index, table: c.table, id: c.id, reason, server }); };
      if (c.action === 'insert') { if (server) conflict('exists'); }
      else if (!server) { if (c.action === 'update') conflict('missing'); }
      else if (Date.parse(String(server.updated_at)) !== Date.parse(String(c.base))) conflict('changed');
    });
    if (conflicts.length) return { status: 'conflict', conflicts };

    const next = structuredClone(this.tables);
    const rows = op.changes.map((c, i) => {
      const list = next[c.table] ?? [];
      const updated_at = c.action === 'delete' ? null : this.stamp();
      if (c.action === 'delete') {
        next[c.table] = list.filter(r => r.id !== c.id);
      } else {
        const old = list.find(r => r.id === c.id);
        const row: Row = { ...(old ?? { ...DEFAULTS[c.table], user_id: FAKE_USER.id, created_at: updated_at }), ...c.row, id: c.id, updated_at };
        if (c.table === 'gym_exercises') checkMuscles(row);
        const same = c.table === 'gym_exercises' && !row.deleted_at ? list.find(r => r.id !== c.id && !r.deleted_at && r.name === row.name) : undefined;
        if (same && !conflicts.length) conflicts.push({ index: i + 1, table: c.table, id: c.id, reason: 'duplicate', constraint: 'gym_exercises_name_active_key', server: same } as Conflict);
        next[c.table] = old ? list.map(r => (r.id === c.id ? row : r)) : [...list, row];
      }
      return { table: c.table, id: c.id, action: c.action, updated_at };
    });
    if (conflicts.length) return { status: 'conflict', conflicts };
    const ids = (table: string): Set<unknown> => new Set((next[table] ?? []).map(r => r.id));
    const workouts = ids('gym_workouts'), exercises = ids('gym_exercises');
    if ((next.gym_sets ?? []).some(s => !workouts.has(s.workout_id) || !exercises.has(s.exercise_id))) throw new Refused('23503', 'insert or update on table "gym_sets" violates foreign key constraint');

    this.tables = next;
    const result = { status: 'applied', op_id: op.id, rows };
    this.applied.set(op.id, result);
    return result;
  }

  /** 行の更新の時刻。変えるたびに進む */
  private stamp(): string { return new Date(++this.clock).toISOString().replace('Z', '+00:00'); }
}

/** 種目の部位の、3つの check */
function checkMuscles({ primary_muscle: main, secondary_muscles }: Row): void {
  const sub = (secondary_muscles ?? []) as unknown[];
  const refuse = (name: string): never => { throw new Refused('23514', `new row for relation "gym_exercises" violates check constraint "gym_exercises_${name}_check"`); };
  if (main != null && !MUSCLES.includes(main)) refuse('primary_muscle');
  if (!sub.every(m => MUSCLES.includes(m))) refuse('secondary_muscles');
  if (main != null && sub.includes(main)) refuse('muscles_distinct');
}

function compare(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}
