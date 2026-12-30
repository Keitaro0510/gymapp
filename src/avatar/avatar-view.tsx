// 今日の画面の体。最初に静止画を出し、3D（avatar.ts）を後から読んで、用意ができたら入れ替える
import { useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';
import type { Muscle } from '../muscles.ts';
import type { Levels } from '../coach/types.ts';
import type { Avatar, Side } from './avatar.ts';
import type { Palette } from './body.ts';
import { COVER, StillBody, describeLevels, useReducedMotion } from './avatar-still.tsx';
import type { Flash } from './avatar-still.tsx';

export interface AvatarLabel { muscle: Muscle; title: string; value: string; unit?: string }

export interface AvatarViewProps {
  levels: Levels;
  palette: Palette;
  side: Side;
  onSide(s: Side): void;
  onPick(m: Muscle | null): void;
  selected?: Muscle | null;
  flash?: Flash | null;
  /** 引き出し線と数字（3つまで） */
  labels?: readonly AvatarLabel[];
  className?: string;
}

export function AvatarView(p: AvatarViewProps): JSX.Element {
  const reduced = useReducedMotion(), now = useRef(p);
  now.current = p;
  const stage = useRef<HTMLDivElement>(null), avatar = useRef<Avatar | null>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const box = stage.current;
    if (!box) return;
    let gone = false, mine: Avatar | null = null, lost = false;
    void (async () => {
      const { createAvatar } = await import('./avatar.ts');
      if (gone) return;
      const made = await createAvatar(box, {
        reducedMotion: reduced,
        onPick: m => now.current.onPick(m),
        onTurnStart() {},
        onHead: s => { if (s !== now.current.side) now.current.onSide(s); },
        onSettle: s => { if (s !== now.current.side) now.current.onSide(s); },
        onLost: () => { lost = true; if (!gone) setLive(false); },
        onMove: () => { if (!gone && !lost) setLive(true); },
      });
      if (gone || lost) { made.dispose(); return; }
      mine = avatar.current = made;
      made.turnTo(now.current.side, true);
      made.setLevels(now.current.levels, now.current.palette, true);
      made.select(now.current.selected ?? null);
    })().catch(() => { /* 読めなければ、静止画のまま */ });
    return () => { gone = true; setLive(false); mine?.dispose(); avatar.current = null; };
  }, [reduced]);

  useEffect(() => { avatar.current?.setLevels(p.levels, p.palette); }, [p.levels, p.palette]);
  useEffect(() => { avatar.current?.turnTo(p.side); }, [p.side]);
  useEffect(() => { avatar.current?.select(p.selected ?? null); }, [p.selected]);
  const flashKey = p.flash?.key;
  useEffect(() => { if (flashKey !== undefined && now.current.flash) avatar.current?.flash(now.current.flash.muscles); }, [flashKey]);

  return (
    <div className={p.className} style={p.className ? undefined : { width: '100%', height: '100%' }} role="img" aria-label={describeLevels(p.levels, p.palette)}>
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        <div style={{ ...COVER, opacity: live ? 0 : 1, visibility: live ? 'hidden' : 'visible', transition: live ? 'opacity .3s .35s, visibility 0s .65s' : 'none' }}>
          <StillBody levels={p.levels} palette={p.palette} side={p.side} onPick={p.onPick} selected={p.selected ?? null} />
        </div>
        <div ref={stage} style={{ ...COVER, opacity: live ? 1 : 0, pointerEvents: live ? 'auto' : 'none', transition: live ? 'opacity .35s' : 'none' }} />
      </div>
    </div>
  );
}
