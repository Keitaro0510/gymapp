// 計算のテストで共通に使う、架空の記録（実在の人の記録ではない）。このファイルはテストではない（名前が .test.mjs で終わらない）
import { DEFAULT_PARTS } from '../src/muscles.ts';

/** 2026-12-30（水）18:00（端末の時刻） */
export const NOW = new Date(2026, 11, 30, 18, 0);

export const set = (ex, kg, reps, rpe = null, note = '') => ({ ex, kg, reps, rpe, note });
/** 同じセットを n 個 */
export const times = (n, ex, kg = 60, reps = 10, rpe = null) => Array.from({ length: n }, () => set(ex, kg, reps, rpe));
/** now の days 日前の hour 時の記録（負なら先の日） */
export const daysAgo = (days, sets, { now = NOW, hour = 18, minute = 0, durationSec } = {}) => ({
  date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, hour, minute).toISOString(),
  sets,
  ...(durationSec === undefined ? {} : { durationSec }),
});

// ---------- 種目 ----------

export const info = (name, primary, secondary = []) => ({ id: `id-${name}`, name, primary, secondary, notes: '', videoUrl: null });
/** 標準の割り当て（src/muscles.ts）のある種目 */
export const known = (...names) => names.map(n => info(n, DEFAULT_PARTS[n].primary, DEFAULT_PARTS[n].secondary));
export const partsOf = infos => new Map(infos.filter(e => e.primary).map(e => [e.name, { primary: e.primary, secondary: e.secondary }]));

/** 18種目（胸3・背中4・脚4・肩3・腕3・腹1） */
export const EXERCISES = known(
  'ベンチプレス', 'スミスインクラインプレス', 'ペックデックフライ',
  'ラットプルダウン', 'シーテッドロウ', 'ワンハンドダンベルロウ', '懸垂',
  'バーベルスクワット', 'レッグプレス', 'レッグカール', 'カーフレイズ',
  'スミスショルダープレス', 'ダンベルサイドレイズ', 'ダンベルリアレイズ',
  'ダンベルカール', 'ハンマーカール', 'トライセプスプレスダウン', 'クランチ',
);
export const PARTS = partsOf(EXERCISES);

// ---------- 約4か月の記録 ----------

// 1種目の中身: [種目, 最初の重さ, 今の重さ, 刻み, 回数]。重さは、最初から今まで少しずつ上がる（ベンチプレスは、最後の1か月ほど同じ重さ）
export const DAY = {
  chest: [['ベンチプレス', 55, 65, 2.5, [8, 8, 7, 6]], ['スミスインクラインプレス', 30, 40, 2.5, [10, 9, 8]], ['ペックデックフライ', 35, 45, 5, [12, 11, 10]], ['トライセプスプレスダウン', 20, 27.5, 2.5, [15, 13, 12]]],
  back: [['ラットプルダウン', 42.5, 52.5, 2.5, [10, 10, 10, 10]], ['シーテッドロウ', 40, 50, 5, [10, 10, 9]], ['ワンハンドダンベルロウ', 18, 24, 2, [10, 10, 10]], ['ダンベルカール', 8, 10, 2, [12, 11, 10]]],
  legs: [['バーベルスクワット', 70, 90, 5, [8, 8, 8, 7]], ['レッグプレス', 100, 140, 10, [10, 10, 10]], ['レッグカール', 30, 40, 5, [12, 12, 11]], ['カーフレイズ', 40, 60, 5, [15, 15, 15]]],
  shoulders: [['スミスショルダープレス', 25, 35, 2.5, [10, 9, 8]], ['ダンベルサイドレイズ', 6, 8, 1, [15, 15, 13]], ['ダンベルリアレイズ', 5, 7, 1, [15, 14, 13]], ['ハンマーカール', 10, 12, 2, [12, 11, 10]], ['クランチ', 0, 0, 1, [20, 20, 18]]],
};

/**
 * 決まった曜日に、分け方を順番に回す人の記録。新しい順（アプリと同じ）。rotation[0] が、いちばん新しい回。
 * skipEvery 回に1回は休む。所要時間は新しい20回にだけ付ける。RPE は、文字・数・空の文字が混ざる
 */
export function rotationLog({ rotation, weekdays, count, skipEvery = 0, now = NOW }) {
  const dates = [];
  for (let i = 1, n = 0; dates.length < count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 19, 30);
    if (!weekdays.includes(d.getDay())) continue;
    n++;
    if (!skipEvery || n % skipEvery !== skipEvery - 1) dates.push(d);
  }
  return dates.map((d, i) => {
    const progress = count > 1 ? 1 - i / (count - 1) : 1; // 0 = いちばん古い、1 = いちばん新しい
    const sets = rotation[i % rotation.length].flatMap(([ex, from, to, step, reps]) => {
      const kg = Math.round((from + (to - from) * Math.min(1, progress * (ex === 'ベンチプレス' ? 1.35 : 1))) / step) * step;
      return reps.map((r, k) => set(ex, kg, r, k === reps.length - 1 ? ['8', 9, ''][i % 3] : null));
    });
    return { date: d.toISOString(), sets, ...(i < 20 ? { durationSec: 1800 + (i % 5) * 60 } : {}) };
  });
}

/** 月・水・土に、背中（と二頭）→ 脚 → 肩（と腕・腹）→ 胸（と三頭）の順で回す人の、約4か月・45回。最後は 12/28（月）の胸、背中は 12/21 から9日あいている */
export function sampleLog(now = NOW) {
  const log = rotationLog({ rotation: [DAY.chest, DAY.shoulders, DAY.legs, DAY.back], weekdays: [1, 3, 6], count: 45, skipEvery: 7, now });
  // 背中の日の3回に1回は、自重の懸垂も
  return log.map((w, i) => (i % 12 === 3 ? { ...w, sets: [...w.sets, ...[8, 7, 6].map(r => set('懸垂', 0, r))] } : w));
}

/**
 * 変わったデータ。0kg・同じ日に2回・文字の RPE・空の RPE・部位のない種目・消した種目・所要時間なし・順番がばらばら・未来の日付・日をまたぐ時刻・セットのない記録。
 * 消した種目（昔の種目）は ODD_PARTS にだけある（種目の一覧には出ない）
 */
export const ODD_EXERCISES = [...known('ベンチプレス', '懸垂', 'バーベルスクワット'), info('部位のない種目', null)];
export const ODD_PARTS = new Map([...partsOf(ODD_EXERCISES), ['昔の種目', { primary: 'biceps', secondary: ['forearm'] }]]);
export function oddLog(now = NOW) {
  return [
    daysAgo(9, [set('昔の種目', 10, 12, '7'), set('部位のない種目', 30, 10, 'abc')], { now }),
    daysAgo(-3, times(5, 'ベンチプレス', 200), { now }),                                     // 3日後（時計がずれた端末など）
    daysAgo(2, [set('ベンチプレス', 60, 10, '8'), set('ベンチプレス', 60, 9, '')], { now, hour: 23, minute: 59, durationSec: null }),
    daysAgo(1, [set('懸垂', 0, 8), set('懸垂', 0, 7, '9.5')], { now, hour: 0, minute: 1 }),    // 日をまたいだ2分後
    daysAgo(2, [set('知らない種目', 5, 5)], { now, hour: 7, durationSec: 0 }),                 // 同じ日の、もう1回
    daysAgo(120, [set('バーベルスクワット', 80, 5, 10)], { now }),
    daysAgo(30, [], { now }),                                                                 // セットのない記録
  ];
}

// ---------- タスク2（次の重さ・種目の種類）の関数の代わり。決まりを簡単にしたもの ----------

const SMALL = ['abs', 'calves', 'forearm', 'biceps', 'triceps'];
const kindIn = parts => ex => {
  const p = parts.get(ex);
  if (p && SMALL.includes(p.primary)) return 'small';
  if (!/レイズ|フライ|カール|エクステンション/.test(ex) && ((p?.secondary.length ?? 0) >= 2 || /プレス|スクワット|デッドリフト|ロウ|懸垂|プルダウン|ディップ|スラスト/.test(ex))) return 'compound';
  return p && ['delt_side', 'delt_rear'].includes(p.primary) ? 'small' : 'isolation';
};
const REPS = { compound: { lo: 6, hi: 10 }, isolation: { lo: 8, hi: 12 }, small: { lo: 10, hi: 15 } };
/** buildMenu に渡すもの。next は、前回と同じ重さ（全部上限の回数までできていれば +2.5kg）。やったことのない種目は null */
export function menuInput({ workouts = [], exercises = EXERCISES, partsByName = partsOf(exercises), target = 'auto', minutes = 45, now = NOW, ...rest } = {}) {
  const kindOf = kindIn(partsByName);
  const repsOf = ex => REPS[kindOf(ex)];
  const next = ex => {
    const past = workouts.filter(w => new Date(w.date) <= now && w.sets.some(s => s.ex === ex)).sort((a, b) => (a.date < b.date ? 1 : -1));
    if (!past.length) return null;
    const last = past[0].sets.filter(s => s.ex === ex);
    const { hi, lo } = repsOf(ex), kg = Math.max(...last.map(s => s.kg)), reps = last.map(s => s.reps), least = Math.min(...reps);
    const sets = Math.min(5, Math.max(2, last.length));
    if (kg > 0 && least >= hi) return { kg: kg + 2.5, reps: lo, repsHi: hi, sets, change: 'up', reason: `前回 ${kg}kg を全部${hi}回できたので +2.5kg` };
    return { kg, reps: Math.min(kg > 0 ? hi : 20, least + 1), repsHi: hi, sets, change: 'same', reason: `前回 ${reps.join('・')}回。あと1回ずつ` };
  };
  return { workouts, exercises, partsByName, target, minutes, now, next, kindOf, repsOf, restOf: ex => (kindOf(ex) === 'compound' ? 150 : 90), ...rest };
}

// ---------- 確かめ ----------

/** 中に NaN・Infinity・読めない日付・「undefined」などの文字が1つでもあれば、その場所を返す（なければ null） */
export function badValue(v, path = '') {
  if (typeof v === 'number') return Number.isFinite(v) ? null : `${path} = ${v}`;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? `${path} は読めない日付` : null;
  if (typeof v === 'string') return /NaN|Infinity|undefined|null|Invalid/.test(v) ? `${path} = ${v}` : null;
  for (const [k, x] of v instanceof Map ? v : Object.entries(v ?? {})) {
    const bad = badValue(x, `${path}.${k}`);
    if (bad) return bad;
  }
  return null;
}
/** 順番をばらばらにする（いつも同じ並びになる） */
export const shuffled = list => list.map((x, i) => [(i * 7919) % 101, i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
