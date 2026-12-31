// Claude が書いた週の講評（表 gym_reviews。maney-app の MCP サーバーが、日曜の夜に書く）を読む。
// 表がまだない・圏外・ログインの期限切れのどれでも、だまって、前に読めた分か null を返す（今日の画面が、端末の計算の文を出す）。
// 記録の同期（src/sync.ts）とは別の通り道で、ここの失敗は、画面の知らせにも送信待ちにも出ない
import { dayKey } from './clock.ts';
import { addDays, periodStart } from './stats.ts';

export interface Review {
  /** その週の月曜（YYYY-MM-DD） */
  weekStart: string;
  body: string;
}

type ReviewStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
interface Options { now?: Date; storage?: ReviewStorage | null }

/** ここで使う分だけの、Supabase のクライアント */
interface Query extends PromiseLike<{ data: unknown; error: unknown }> {
  order(column: string, options: { ascending: boolean }): Query;
  limit(count: number): Query;
}
export interface ReviewClient { from(table: string): { select(columns: string): Query } }

/** これより前に始まった週の講評は、出さない（日） */
const KEEP_DAYS = 14;

const keyOf = (userId: string): string => `gym:${userId}:review`;

function browserStorage(): ReviewStorage | null {
  try { return globalThis.localStorage ?? null; } catch { return null; } // 端末の設定で使えないとき
}

/** 使える講評だけを通す（形・2週間以内・先の週でない） */
function usable(weekStart: unknown, body: unknown, now: Date): Review | null {
  if (typeof weekStart !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(weekStart) || typeof body !== 'string' || !body.trim()) return null;
  if (weekStart < dayKey(addDays(now, -KEEP_DAYS)) || weekStart > dayKey(periodStart('week', now))) return null;
  return { weekStart, body: body.trim() };
}

/** 前に読めた講評。すぐ出すときに使う */
export function savedReview(userId: string, { now = new Date(), storage = browserStorage() }: Options = {}): Review | null {
  try {
    const v = JSON.parse(storage?.getItem(keyOf(userId)) ?? 'null') as Partial<Review> | null;
    return usable(v?.weekStart, v?.body, now);
  } catch { return null; }
}

function remember(userId: string, review: Review | null, storage: ReviewStorage | null): void {
  try {
    if (review) storage?.setItem(keyOf(userId), JSON.stringify(review));
    else storage?.removeItem(keyOf(userId));
  } catch { /* 覚えられなくても、今の画面には出せる */ }
}

/** いちばん新しい講評。なければ null。失敗しても投げない */
export async function loadReview(supa: ReviewClient, userId: string, { now = new Date(), storage = browserStorage() }: Options = {}): Promise<Review | null> {
  try {
    const { data, error } = await supa.from('gym_reviews').select('week_start,body').order('week_start', { ascending: false }).limit(4);
    if (error || !Array.isArray(data)) return savedReview(userId, { now, storage });
    const reviews = (data as ({ week_start?: unknown; body?: unknown } | null)[]).flatMap(r => usable(r?.week_start, r?.body, now) ?? []);
    const newest = reviews.reduce<Review | null>((a, b) => (a && a.weekStart >= b.weekStart ? a : b), null);
    remember(userId, newest, storage);
    return newest;
  } catch { return savedReview(userId, { now, storage }); }
}
