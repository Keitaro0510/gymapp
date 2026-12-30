// コーチのひとことと、主ボタンの中身を決める。入力中の記録があれば、その続きが先
import type { CoachMessage } from '../../coach/message.ts';
import { goTab, openOverlay } from '../../navigation.ts';
import { GhostButton, PrimaryButton, useNow, useStore } from '../../react/index.ts';
import { draftStore, finishInfo, isStaleDraft, type Draft } from '../../session.ts';
import { daysBetween, formatDaysAgo } from '../../stats.ts';

/** 記録の様子: 読み込み前（この端末に写しがない）・1件もない・部位の付いた種目がない・ふつう */
export type Situation = 'loading' | 'unread' | 'empty' | 'no-parts' | 'ready';

export interface Words { eyebrow: string; headline: string }

function draftWords(draft: Draft, now: Date): Words {
  const names = [...new Set(draft.sets.map(s => s.ex))], last = new Date(Math.max(...draft.sets.map(s => s.at)));
  const what = names.length > 1 ? `${names[0]}など${names.length}種目` : names[0] ?? '';
  if (!isStaleDraft(draft, now.getTime())) return { eyebrow: what, headline: '記録の途中です' };
  const days = daysBetween(last, now);
  return { eyebrow: `${what}。終えると、${days ? formatDaysAgo(days) : 'その時刻'}の記録になります。`, headline: days ? `${formatDaysAgo(days)}の記録が、途中です` : '記録が、途中のままです' };
}

export function wordsOf(message: CoachMessage, situation: Situation, draft: Draft, now: Date): Words {
  if (draft.sets.length) return draftWords(draft, now);
  if (situation === 'loading') return { eyebrow: '記録と体の図が、もうすぐ出ます。', headline: '読み込んでいます' };
  if (situation === 'unread') return { eyebrow: '通信できる所で開くと、体と記録が出ます。', headline: 'まだ記録を読めていません' };
  return message;
}

/** 何セットまで入れたか・何分たったか（3時間以上あいたものは、時間を出さない） */
function draftNote(draft: Draft, now: Date): string {
  const sec = isStaleDraft(draft, now.getTime()) ? null : finishInfo(draft, now.getTime()).durationSec;
  return `${draft.sets.length}セット${sec ? `・${Math.max(1, Math.round(sec / 60))}分` : ''}`;
}

/** だいだいにするのは、いま押してほしいときだけ。今日もう記録した日・どこも回復中の日は、ふちだけのボタンにする */
export function MainButton({ situation, quiet }: { situation: Situation; quiet: boolean }) {
  const draft = useStore(draftStore), now = useNow(60_000);
  if (draft.sets.length) return <PrimaryButton onClick={() => goTab('log')}>記録のつづき<span className="text-15 font-normal">（{draftNote(draft, now)}）</span></PrimaryButton>;
  if (situation === 'no-parts') return <PrimaryButton onClick={() => openOverlay({ kind: 'exercises' })}>種目の部位を付ける</PrimaryButton>;
  if (situation !== 'ready') return <PrimaryButton onClick={() => goTab('log')}>記録をはじめる</PrimaryButton>;
  const open = () => openOverlay({ kind: 'menu' });
  return quiet ? <GhostButton onClick={open}>メニューを組む</GhostButton> : <PrimaryButton onClick={open}>メニューを組む</PrimaryButton>;
}
