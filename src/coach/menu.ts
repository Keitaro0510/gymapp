// 部位と時間から、今日のメニューを組む。DOM にも通信にも触れない純粋な関数で、同じ入力ならいつも同じ結果になる。
// 種目は、登録してあるものだけから選ぶ。次の重さと回数・種目の種類・休憩は、引数の関数で受け取る（src/coach/progression.ts などのもの）
import type { ExerciseInfo } from '../gym-rows.ts';
import type { Muscle } from '../muscles.ts';
import { daysBetween, dayKey } from '../stats.ts';
import type { Workout } from '../types.ts';
import { median, pastWorkouts } from './common.ts';
import { MENU_PARTS, PART_LABEL, RECENT_DAYS, isRested, isSettled, isSideMuscle, mainParts, partOf, partStatuses, pickPart, type PartStatus } from './parts.ts';
import { muscleRecovery } from './recovery.ts';
import type { ExerciseKind, Menu, MenuItem, MenuPart, MenuTarget, NextTarget, PartsByName, RepRange } from './types.ts';
import { weeklySets } from './weekly-sets.ts';

export { MENU_PARTS };

export interface MenuInput {
  workouts: readonly Workout[];
  exercises: readonly ExerciseInfo[];
  partsByName: PartsByName;
  target: MenuTarget;
  minutes: number;
  now: Date;
  next(ex: string): NextTarget | null;
  kindOf(ex: string): ExerciseKind;
  restOf(ex: string): number;
  repsOf(ex: string): RepRange;
  /** 外した種目（別の種目に替えるとき） */
  exclude?: readonly string[];
  /** 必ず先頭に入れる種目（選んだ部位の種目のときだけ） */
  with?: string;
}

// 時間とセット数の決まり。調査をもとにした目安で、研究で決まった値ではない。調整したいときはここだけ直す
/** 着替えのあとの準備運動 */
const WARMUP_SEC = 300;
/** 混んでいるときなどの余り。メニューを選んだ時間いっぱいには組まない */
const SPARE_SEC = 180;
/** 種目ごとの準備（器具の移動・軽い重さで慣らす） */
const SETUP_SEC = 90;
/** 1セットの動作 */
const SET_SEC = 40;
const DEFAULT_MINUTES = 45;
const DEFAULT_SETS = 3, MIN_SETS = 2, MAX_SETS = 5;
/** ほかの種目を足す前に増やすのは、1種目このセット数まで */
const GROW_FIRST = 4;
/** 選んだ部位は、このセット数くらいまで（もう1種目入れると超えるなら、別の部位に移る） */
const PART_SETS = 10;
/** 時間が余ったときに、選んだ部位を増やす上限 */
const PART_SETS_MAX = 12;
/** 1種目に、使える時間のこの割合までしか使わない（短い時間で、1種目だけにならないように） */
const SHARE_MAX = 0.55;
/** これだけ時間が余れば、もう1つ別の部位を足す（複合種目が3セット入る長さ） */
const ROOM_FOR_PART_SEC = 510;
/** 直近の週のセット数がこれ以上の部位は、ついでの種目では後回し */
const ENOUGH_SETS = 10;
/** その部位でいちばんやっている種目の、この割合より少ない日数しかやっていない種目は、「試しただけ」とみなして後回し */
const REGULAR_SHARE = 1 / 3;
/** ついでには入れない種目（準備も疲れも大きい） */
const HEAVY_LIFT = /デッドリフト|スクワット/;
/** 重さを足さずにやる種目。初めてのときに「重さを探しましょう」と書かない */
const BODYWEIGHT = /懸垂|ディップ|クランチ|レッグレイズ|アブローラー/;

// 所要時間の補正（実際÷見積もり）
const PACE_MIN_COUNT = 5, PACE_RECENT = 20, PACE_MIN = 0.7, PACE_MAX = 1.5;
/** 見積もりがこれより短い回・実際が見積もりのこの割合より短い回（あとからまとめて入力した回）は、比べない */
const PACE_MIN_EST_SEC = 600, PACE_TOO_FAST = 0.3;

/** 動きの種類。上から順に見て、最初に当てはまったもの。どれでもなければ、名前ごとに別の動きとみなす */
const MOVES: readonly (readonly [string, RegExp])[] = [
  ['脚で押す', /レッグプレス/],
  ['肘を伸ばす', /プレスダウン|スカルクラッシャー|トライセプス|キックバック/],
  ['縦に引く', /プルダウン|懸垂/],
  ['胸を閉じる', /フライ/],
  ['横に上げる', /サイドレイズ|ラテラルレイズ/],
  ['ひじから上げる', /アップライト/],
  ['斜めに押す', /インクライン.*プレス/],
  ['押す', /プレス|ディップ/],
  ['横に引く', /ロウ/],
  ['股関節で上げる', /デッドリフト|ヒップスラスト/],
  ['しゃがむ', /スクワット|ランジ/],
  ['曲げる', /カール/],
];

interface Candidate {
  ex: string;
  muscle: Muscle;
  part: MenuPart;
  secondary: readonly Muscle[];
  kind: ExerciseKind;
  move: string;
  /** 主の部位が、すすめてよい（isRested） */
  rested: boolean;
  /** 直近90日にやった日数 */
  days: number;
  /** 0 = ふだんやっている、1 = 試しただけ、2 = 90日より前、3 = まだ */
  tier: number;
  target: NextTarget;
}

interface Survey {
  candidates: Candidate[];
  parts: PartStatus[];
  weekSets: ReadonlyMap<Muscle, number>;
  /** 記録がたまっていて、続けている人 */
  settled: boolean;
  /** その種目を n セットやる見積もりの秒数 */
  seconds(c: Candidate, sets: number): number;
}

const KIND_ORDER: Record<ExerciseKind, number> = { compound: 0, isolation: 1, small: 2 };
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const exerciseSeconds = (sets: number, restSec: number): number => SETUP_SEC + sets * SET_SEC + (sets - 1) * restSec;

/** その人の進み方（実際÷見積もり）。所要時間は「最初のセットを記録してから、終わりまで」なので、見積もりも同じ区間で比べる */
function paceOf(workouts: readonly Workout[], input: MenuInput): number {
  const ratios: number[] = [];
  for (const w of workouts) {
    if (!w.durationSec || !(w.durationSec > 0)) continue;
    const counts = new Map<string, number>();
    for (const s of w.sets) counts.set(s.ex, (counts.get(s.ex) ?? 0) + 1);
    const est = [...counts].reduce((a, [ex, n]) => a + exerciseSeconds(n, input.restOf(ex)), 0) - SETUP_SEC - SET_SEC;
    const ratio = w.durationSec / est;
    if (est >= PACE_MIN_EST_SEC && ratio >= PACE_TOO_FAST) ratios.push(ratio);
  }
  const recent = ratios.slice(-PACE_RECENT);
  return recent.length >= PACE_MIN_COUNT ? clamp(median(recent) as number, PACE_MIN, PACE_MAX) : 1;
}

/** 候補の種目・部位の様子・時間の見積もり方をそろえる。部位のない種目は入らない */
function survey(input: MenuInput): Survey {
  const { workouts, partsByName, now } = input;
  const past = pastWorkouts(workouts, now);
  const recovery = muscleRecovery(workouts, partsByName, now);
  const byMuscle = new Map(recovery.map(r => [r.muscle, r]));

  const recentDays = new Map<string, Set<string>>(), everDone = new Set<string>();
  for (const { at, w } of past) for (const s of w.sets) {
    everDone.add(s.ex);
    if (daysBetween(at, now) > RECENT_DAYS) continue;
    let days = recentDays.get(s.ex);
    if (!days) recentDays.set(s.ex, days = new Set());
    days.add(dayKey(at));
  }

  const excluded = new Set(input.exclude ?? []), seen = new Set<string>();
  const candidates: Candidate[] = [];
  for (const { name } of input.exercises) {
    const parts = partsByName.get(name);
    if (!parts?.primary || excluded.has(name) || seen.has(name)) continue;
    seen.add(name);
    const label = name.normalize('NFKC');
    candidates.push({
      ex: name, muscle: parts.primary, part: partOf(parts.primary), secondary: parts.secondary, kind: input.kindOf(name),
      move: MOVES.find(([, re]) => re.test(label))?.[0] ?? name,
      rested: isRested(byMuscle.get(parts.primary)),
      days: recentDays.get(name)?.size ?? 0,
      tier: everDone.has(name) ? 2 : 3,
      target: input.next(name) ?? firstTime(name, input.repsOf(name)),
    });
  }
  for (const c of candidates) {
    const most = Math.max(...candidates.filter(x => x.part === c.part).map(x => x.days));
    if (c.days) c.tier = c.days >= most * REGULAR_SHARE ? 0 : 1;
  }

  const pace = paceOf(past.map(x => x.w), input);
  return {
    candidates,
    parts: partStatuses(workouts, partsByName, recovery, now),
    weekSets: new Map(weeklySets(workouts, partsByName, now).map(m => [m.muscle, m.sets])),
    settled: isSettled(past),
    seconds: (c, sets) => Math.round(pace * exerciseSeconds(sets, input.restOf(c.ex))),
  };
}

function firstTime(ex: string, { lo, hi }: RepRange): NextTarget {
  const how = BODYWEIGHT.test(ex) ? 'あと2回はできる所で止めましょう' : `${lo}回できて、あと2回はできる重さを探しましょう`;
  return { kg: 0, reps: lo, repsHi: hi, sets: DEFAULT_SETS, change: 'first', reason: `初めての種目。${how}` };
}

const usualSets = (c: Candidate): number => clamp(Math.round(c.target.sets) || DEFAULT_SETS, MIN_SETS, MAX_SETS);

function toItem(c: Candidate, sets: number, input: MenuInput, s: Survey, prefix = ''): MenuItem {
  const { kg, reps, repsHi, change, reason } = c.target;
  return { ex: c.ex, sets, kg, reps, repsHi, restSec: input.restOf(c.ex), reason: prefix + reason, change, seconds: s.seconds(c, sets) };
}

/** メニューの見積もり（分）。準備運動の5分を入れる。画面で種目を外した・替えたときの数え直しにも使う */
export function menuMinutes(items: readonly { seconds: number }[]): number {
  return Math.round((WARMUP_SEC + items.reduce((a, i) => a + i.seconds, 0)) / 60);
}

/** list の中で、比べる数の並びがいちばん小さいもの。全部同じなら、先にあるほう（種目の一覧の順） */
function first(list: readonly Candidate[], key: (c: Candidate) => readonly number[]): Candidate | undefined {
  const less = (a: readonly number[], b: readonly number[]): boolean => { const i = a.findIndex((v, k) => v !== b[k]); return i >= 0 && (a[i] as number) < (b[i] as number); };
  return list.reduce<Candidate | undefined>((best, c) => (best && !less(key(c), key(best)) ? best : c), undefined);
}

interface Pick { c: Candidate; sets: number; /** 0 = 選んだ部位、1 = 足した別の部位、2 = ついでの小さい種目 */ group: number }

/** 部位と時間からメニューを組む。選んだ部位（おまかせなら全部）に、部位の付いた種目が1つもなければ null */
export function buildMenu(input: MenuInput): Menu | null {
  const s = survey(input);
  const mains = mainParts(s.candidates.map(c => c.ex), input.partsByName);
  const part = input.target === 'auto' ? pickPart(s.parts, mains) : s.parts.find(p => p.id === input.target) ?? null;
  if (!part || !s.candidates.some(c => c.part === part.id)) return null;

  const minutes = Number.isFinite(input.minutes) ? input.minutes : DEFAULT_MINUTES;
  const budget = minutes * 60 - WARMUP_SEC - SPARE_SEC;
  const picks: Pick[] = [];
  const left = (): number => budget - picks.reduce((a, p) => a + s.seconds(p.c, p.sets), 0);
  const setsIn = (group: number): number => picks.reduce((a, p) => a + (p.group === group && !(group === 0 && isSide(p.c)) ? p.sets : 0), 0);
  const unused = (c: Candidate): boolean => !picks.some(p => p.c === c);

  // 脚の日のカーフレイズのように、選んだ部位の中の小さい部位は、ついでの種目として数える（それしかなければ主役）
  const partPool = s.candidates.filter(c => c.part === part.id);
  // 主が脊柱起立筋の大きい種目（デッドリフト）は、休めているときだけ主役にする（背中が休めたかは、脊柱起立筋を数えずに決めているので）
  const bigPool = partPool.filter(c => !isSideMuscle(c.muscle) || (c.kind === 'compound' && c.rested));
  const mainPool = bigPool.length ? bigPool : partPool;
  const isSide = (c: Candidate): boolean => !mainPool.includes(c);

  /** ふだんのセット数から2セットまで減らして、入るセット数。入らなければ 0 */
  const fit = (c: Candidate, min = MIN_SETS): number => {
    for (let n = usualSets(c); n >= min; n--) {
      const sec = s.seconds(c, n);
      if (sec <= left() && (n === MIN_SETS || sec <= budget * SHARE_MAX)) return n;
    }
    return 0;
  };
  /** 同じ部位の中での選ぶ順: ふだんやっている種目 → 休めている部位 → 筋肉と動きが重ならない → 複合から → やった日数の多い順 */
  const overlap = (c: Candidate): number => picks.filter(p => p.c.muscle === c.muscle).length + picks.filter(p => p.c.move === c.move).length;
  const byFit = (c: Candidate): number[] => [c.tier, c.rested ? 0 : 1, overlap(c), KIND_ORDER[c.kind], -c.days];
  /** もう1種目入れても、選んだ部位のセット数の目安を超えない */
  const roomInPart = (): boolean => setsIn(0) + MIN_SETS <= PART_SETS;
  const fill = (pool: readonly Candidate[], group: number, more: () => boolean): void => {
    let rest = pool.filter(unused);
    const usual = rest.some(c => c.tier === 0);
    while (rest.length && more()) {
      const c = first(rest, byFit) as Candidate;
      const strange = usual && c.tier > 0; // ふだんやっていない種目は、3セット入るときだけ。同じ筋肉・同じ動きの種目がもうあれば、入れない
      const sets = strange && overlap(c) > 1 ? 0 : fit(c, strange ? DEFAULT_SETS : MIN_SETS);
      if (sets) picks.push({ c, sets, group });
      rest = rest.filter(x => x !== c);
    }
  };
  /** 時間が余っていれば、選んだ部位の種目を1セットずつ増やす（セットの少ないものから。同じなら複合から）。初めての種目は増やさない */
  const grow = (total: number, each: number): void => {
    while (part.rested && setsIn(0) < total) {
      const p = picks.filter(x => x.group === 0 && x.sets < each && x.c.target.change !== 'first' && s.seconds(x.c, x.sets + 1) - s.seconds(x.c, x.sets) <= left())
        .sort((a, b) => a.sets - b.sets || KIND_ORDER[a.c.kind] - KIND_ORDER[b.c.kind])[0];
      if (!p) return;
      p.sets++;
    }
  };
  /** 別の部位を1つ足す。目安の時間を過ぎていて、選んだ部位をもう一度使わない種目だけ */
  const usedParts = new Set<MenuPart>([part.id, 'abs']);
  const mainMuscles = (MENU_PARTS.find(p => p.id === part.id) as { muscles: readonly Muscle[] }).muscles;
  const addPart = (): void => {
    if (left() < ROOM_FOR_PART_SEC) return;
    const pool = s.candidates.filter(c => c.rested && !usedParts.has(c.part) && !isSideMuscle(c.muscle) && !HEAVY_LIFT.test(c.ex) && !c.secondary.some(m => mainMuscles.includes(m)));
    const next = pickPart(s.parts.filter(p => p.rested), new Set(pool.map(c => c.part)));
    if (!next) return;
    usedParts.add(next.id);
    const before = picks.length;
    fill(pool.filter(c => c.part === next.id), 1, () => picks.length < before + 2);
  };
  /** ついでの小さい種目: 選んだ部位の残り → 選んだ種目で一緒に使う部位（背中なら二頭筋）→ 上半身・下半身が同じ部位 → 週のセット数が少ない部位。1つの筋肉に1種目 */
  const far = (c: Candidate): boolean => c.part !== 'abs' && part.id !== 'abs' && (c.part === 'legs') !== (part.id === 'legs');
  const addSmall = (count: number, min: number): void => {
    for (let i = 0; i < count; i++) {
      const pool = s.candidates.filter(c => unused(c) && c.rested && c.kind === 'small' && (c.part !== part.id || isSide(c)) && !picks.some(p => p.c.muscle === c.muscle) && fit(c, min));
      const week = (c: Candidate): number => s.weekSets.get(c.muscle) ?? 0;
      const together = (c: Candidate): number => picks.filter(p => p.group === 0 && p.c.secondary.includes(c.muscle)).length;
      // 続けている人には、ふだんやっている種目を先に。始めたばかりの人には、まだの種目も（同じ種目ばかりが続かないように）
      const c = first(pool, x => [s.settled ? x.tier : 0, x.part === part.id ? 0 : 1, week(x) >= ENOUGH_SETS ? 1 : 0, -together(x), far(x) ? 1 : 0, week(x), -x.days]);
      if (!c) return;
      picks.push({ c, sets: fit(c, min), group: 2 });
    }
  };

  const lead = partPool.find(c => c.ex === input.with);
  if (lead) picks.push({ c: lead, sets: fit(lead) || MIN_SETS, group: 0 });
  fill(mainPool, 0, roomInPart);
  if (!picks.length) picks.push({ c: first(mainPool, byFit) as Candidate, sets: MIN_SETS, group: 0 }); // どんなに短くても、必ず1種目
  grow(PART_SETS, GROW_FIRST);
  if (roomInPart()) addPart(); // 選んだ部位の種目が少ないとき
  addSmall(2, MIN_SETS);
  grow(PART_SETS_MAX, MAX_SETS);
  addPart();
  addSmall(2, DEFAULT_SETS);
  addPart();

  const group = (p: Pick): number => (p.c.part === part.id ? 0 : p.group);
  const ordered = [...picks].sort((a, b) => Number(b.c === lead) - Number(a.c === lead) || group(a) - group(b) || (group(a) < 2 ? KIND_ORDER[a.c.kind] - KIND_ORDER[b.c.kind] : 0));
  const told = new Set<MenuPart>([part.id]);
  const items = ordered.map(({ c, sets }) => {
    const prefix = told.has(c.part) ? '' : `残りの時間で${PART_LABEL[c.part]}も。`;
    told.add(c.part);
    return toItem(c, sets, input, s, prefix);
  });
  return { part: part.id, minutes, estMinutes: menuMinutes(items), items, why: whyPart(part, input, s) };
}

function whyPart(p: PartStatus, input: MenuInput, s: Survey): string {
  const label = PART_LABEL[p.id];
  const noLog = s.parts.every(x => x.days === null);
  if (noLog) return input.target === 'auto' ? `まずは${label}から始めます` : `${label}から始めます`;
  if (input.target === 'auto') {
    if (!p.rested) return `どこも回復中です。いちばん休めているのは${label}`;
    return p.days === null ? `まだ記録のない${label}にしました` : `${p.days}日あいた${label}にしました`;
  }
  if (!p.rested) return `${label}はまだ回復中です。目安まであと${p.hoursLeft}時間`;
  return p.days === null ? `${label}は、まだ記録がありません` : `${label}は${p.days}日あいています`;
}

/** 替えられる種目: 同じ部位で、メニューにないもの（同じ筋肉・ふだんやっているものを先に）。一度外した種目は最後。セット数は元の種目と同じ */
export function swapOptions(menu: Menu, ex: string, input: MenuInput): MenuItem[] {
  const s = survey({ ...input, exclude: [] });
  const item = menu.items.find(i => i.ex === ex), from = s.candidates.find(c => c.ex === ex);
  if (!item || !from) return [];
  const inMenu = new Set(menu.items.map(i => i.ex)), dropped = new Set(input.exclude ?? []);
  const key = (c: Candidate): number[] => [dropped.has(c.ex) ? 1 : 0, c.muscle === from.muscle ? 0 : 1, c.tier, c.rested ? 0 : 1, -c.days];
  let rest = s.candidates.filter(c => c.part === from.part && !inMenu.has(c.ex));
  const options: MenuItem[] = [];
  while (rest.length) {
    const c = first(rest, key) as Candidate;
    options.push(toItem(c, item.sets, input, s));
    rest = rest.filter(x => x !== c);
  }
  return options;
}
