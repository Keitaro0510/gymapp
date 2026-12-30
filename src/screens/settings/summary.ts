// 設定の画面に出す文と数字の計算。DOM にも通信にも触れない
import type { ParsedBackup } from '../../backup.ts';
import { assertSet, newWorkouts } from '../../gym-rows.ts';
import type { AppState } from '../../state.ts';
import { daysBetween, periodSeries, periodStart } from '../../stats.ts';
import type { Workout } from '../../types.ts';

/** 終わった週（最大 weeks 週）の、トレーニングした日数の平均。始めたばかりなら、始めた週から数える。終わった週がまだなければ null */
export function averageDays(workouts: readonly Workout[], now: Date, weeks = 4): number | null {
  let first = Infinity;
  for (const w of workouts) first = Math.min(first, new Date(w.date).getTime() || Infinity);
  if (first === Infinity) return null;
  const begun = Math.round(daysBetween(periodStart('week', new Date(first)), periodStart('week', now)) / 7);
  const n = Math.min(weeks, begun);
  if (n < 1) return null;
  const days = periodSeries([...workouts], 'week', now, n + 1).slice(0, -1).reduce((sum, p) => sum + p.days, 0);
  return Math.round(days / n * 10) / 10;
}

// ---------- バックアップ ----------

export interface ImportPlan { workouts: number; exercises: number; from: Date | null; to: Date | null }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isSet = (s: unknown): boolean => isObject(s) && typeof s.ex === 'string';
const isWorkout = (w: unknown): boolean => isObject(w) && !Number.isNaN(new Date(w.date as string).getTime()) && Array.isArray(w.sets) && w.sets.every(isSet);

/** 読み込むと足される記録と種目の数。読み込めないファイルなら、その理由を Error で投げる */
export function importPlan(now: Pick<AppState, 'workouts' | 'exercises'>, file: ParsedBackup): ImportPlan {
  if (!file.ok && file.reason === 'unreadable') throw new Error('ファイルを読み込めませんでした');
  if (!file.ok || !file.workouts.every(isWorkout) || !(file.exercises ?? []).every(name => typeof name === 'string')) throw new Error('バックアップ形式が正しくありません');
  const news: Workout[] = newWorkouts(now.workouts, file.workouts);
  for (const w of news) w.sets.forEach(assertSet); // 重さや回数が使えない値なら、どの記録かを伝える
  const dates = news.map(w => new Date(w.date)).sort((a, b) => a.getTime() - b.getTime());
  return {
    workouts: dates.length,
    exercises: [...new Set(file.exercises ?? [])].filter(name => !now.exercises.includes(name)).length,
    from: dates[0] ?? null, to: dates.at(-1) ?? null,
  };
}

// ---------- 同期 ----------

export interface SyncSummary { kind: 'saved' | 'waiting' | 'sending' | 'stopped' | 'loading' | 'copy' | 'none'; text: string; sub?: string }

/** 同期の状態を、いちばん伝えたいこと1つに */
export function syncSummary(s: Pick<AppState, 'outbox' | 'remoteReady' | 'sending' | 'loadingRemote' | 'sendBlocked' | 'server'>): SyncSummary {
  const n = s.outbox.length;
  if (n && s.sendBlocked) return { kind: 'stopped', text: `${n}件の変更を、送らずに止めています`, sub: 'この端末に残っています。どうするかを選ぶと、続きを送ります' };
  if (n && s.sending) return { kind: 'sending', text: `${n}件の変更を送っています` };
  if (n) return { kind: 'waiting', text: `送れていない変更が${n}件あります`, sub: 'この端末に保存してあります。つながったら、自動で送ります' };
  if (s.remoteReady) return { kind: 'saved', text: 'すべてサーバーに保存されています' };
  if (s.loadingRemote) return { kind: 'loading', text: 'サーバーから読み込んでいます' };
  return s.server
    ? { kind: 'copy', text: '前に読み込んだ記録を出しています', sub: '送れていない変更はありません' }
    : { kind: 'none', text: 'まだサーバーから読み込めていません' };
}
