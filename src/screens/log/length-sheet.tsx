// 休憩の長さ。種目ごとに覚える。手で休憩を始めることもできる
import { Chip, GhostButton, Sheet, useStore } from '../../react/index.ts';
import type { ExerciseKind } from '../../coach/types.ts';
import { draftStore, startRest } from '../../session.ts';
import { restSecOf, settingsStore, updateSettings } from '../../settings.ts';
import { formatClock } from '../../timer-core.ts';
import { unlockSound } from './rest.ts';

const CHOICES = [60, 90, 120, 150, 180, 240, 300];

export function LengthSheet({ open, onClose, ex, kind }: { open: boolean; onClose(): void; ex: string; kind: ExerciseKind }) {
  const settings = useStore(settingsStore), { rest } = useStore(draftStore);
  const own = settings.restByExercise[ex], sec = restSecOf(ex, kind, settings);
  const { [ex]: _, ...others } = settings.restByExercise;
  const usual = restSecOf(ex, kind, { ...settings, restByExercise: others });
  const resting = rest !== null && Date.now() < rest.endsAt;
  const choose = (next: number | null): void => {
    updateSettings({ restByExercise: next === null ? others : { ...others, [ex]: next } });
    if (resting) startRest(next ?? usual); // 休んでいる途中なら、選んだ長さで今から数え直す（今までの版と同じ）
    onClose();
  };
  const choices = CHOICES.includes(sec) ? CHOICES : [...CHOICES, sec].sort((a, b) => a - b);
  return (
    <Sheet open={open} onClose={onClose} title="休憩の長さ" footer={resting ? undefined : <GhostButton icon="timer" onClick={() => { unlockSound(); startRest(sec); onClose(); }}>今から {formatClock(sec * 1000)} 休む</GhostButton>}>
      <p className="mb-3 text-14 text-ice">{ex}の長さとして覚えます{resting && '。選ぶと、今から数え直します'}</p>
      <div className="grid grid-cols-4 gap-2">
        {choices.map(s => <Chip key={s} className="num log-length-chip" selected={s === sec} onClick={() => choose(s)}>{formatClock(s * 1000)}</Chip>)}
      </div>
      {own !== undefined && <button type="button" className="mt-3 text-15 text-ice underline underline-offset-4" onClick={() => choose(null)}>おまかせにもどす（{formatClock(usual * 1000)}）</button>}
    </Sheet>
  );
}
