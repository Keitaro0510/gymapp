// 今日の画面の体。最初に静止画を出し、3D（avatar.ts）を後から読んで、用意ができたら、なめらかに入れ替える。
// 3D が使えないとき（WebGL2 がない・読めない・途中で失われた）は、静止画のまま、同じように動かせる
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { JSX, PointerEvent } from 'react';
import type { Muscle } from '../muscles.ts';
import type { Levels } from '../coach/types.ts';
import type { Avatar, Side } from './avatar.ts';
import type { Palette } from './body.ts';
import { COVER, StillBody, describeLevels, useReducedMotion } from './avatar-still.tsx';
import type { Flash } from './avatar-still.tsx';
import { Callouts, stillTip } from './callouts.tsx';
import type { AvatarLabel, CalloutsHandle, Tip } from './callouts.tsx';
import { loadThree } from './three.ts';

export type { Flash, Palette, Side } from './avatar-still.tsx';
export type { AvatarLabel } from './callouts.tsx';

export interface AvatarViewProps {
  levels: Levels;
  palette: Palette;
  side: Side;
  /** 指で回して、止まる向きが決まったとき。side を、この値に変える */
  onSide(s: Side): void;
  /** 部位を押した（体の、光る部位でない所は null。体の外は呼ばない） */
  onPick(m: Muscle | null): void;
  selected?: Muscle | null;
  flash?: Flash | null;
  /** 引き出し線と数字。3つまで。この向きから見えない部位の分は出さない。大事な順に並べる */
  labels?: readonly AvatarLabel[];
  /** すっかり隠れている間は true（描くのを止める） */
  covered?: boolean;
  className?: string;
}

const START_AFTER = 350;  // 画面が現れる動きが終わるまで、3Dを作り始めない（作る間は、画面が一瞬止まるため）
const RETRY_AFTER = 800;
const FLIP = 560;         // 静止画が裏返る時間
const FLASH_MS = 2300;

const wait = (ms: number) => new Promise<void>(done => { setTimeout(done, ms); });

/** 見えているか（画面の中にあり、アプリが表にある）を見張る */
function watch(el: Element, change: (on: boolean) => void): { seen: Promise<void>; stop(): void } {
  let near = true, first = () => {};
  const seen = new Promise<void>(done => { first = done; });
  const tell = () => { const on = near && document.visibilityState !== 'hidden'; if (on) first(); change(on); };
  const io = new IntersectionObserver(list => { near = list[list.length - 1]?.isIntersecting ?? true; tell(); });
  io.observe(el); document.addEventListener('visibilitychange', tell);
  return { seen, stop() { io.disconnect(); document.removeEventListener('visibilitychange', tell); } };
}

/**
 * 3Dの体。大きさは className で決める（渡さなければ、置いた所いっぱい）。体は、その中に収まる大きさで、真ん中に出る。
 * 数字は体の左右の空いた所（首・ひじ・ひざの横）に出るので、画面の見出しとは重ならないように、置く場所の上を空ける
 */
export function AvatarView(p: AvatarViewProps): JSX.Element {
  const reduced = useReducedMotion(), now = useRef(p), asked = useRef(p.side);
  now.current = p; asked.current = p.side;
  const stage = useRef<HTMLDivElement>(null), avatar = useRef<Avatar | null>(null), callouts = useRef<CalloutsHandle>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [live, setLive] = useState(false);     // 3D を見せている
  const [again, setAgain] = useState(0);       // 途中で失われて、作り直した回数
  const [settled, setSettled] = useState<Side | null>(p.side); // 止まっている向き。回っている間は null
  const flashUntil = useRef(0);

  useLayoutEffect(() => {
    const box = stage.current;
    if (!box) return;
    const measure = () => setSize(s => (s.width === box.clientWidth && s.height === box.clientHeight ? s : { width: box.clientWidth, height: box.clientHeight }));
    const sized = new ResizeObserver(measure);
    measure(); sized.observe(box);
    return () => sized.disconnect();
  }, []);

  // ---- 3D を作る・捨てる ----
  useEffect(() => {
    const box = stage.current;
    if (!box) return;
    let gone = false, drawn = false, shownAt = 0, made: Avatar | null = null, timer = 0;
    const visible = watch(box, on => { if (on && !now.current.covered) made?.resume(); else made?.pause(); });
    const end = () => {
      gone = true; clearTimeout(timer); visible.stop();
      made?.dispose(); avatar.current = null;
      setLive(false); setSettled(now.current.side);
    };
    const head = (s: Side) => { if (!gone && s !== asked.current) { asked.current = s; now.current.onSide(s); } };
    const show = () => { if (gone) return; shownAt = performance.now(); setLive(true); setSettled(now.current.side); };
    const start = async () => {
      const load = loadThree().then(() => import('./avatar.ts'));
      load.catch(() => { /* 下の await で受ける */ });
      await Promise.all([visible.seen, wait(again ? RETRY_AFTER : START_AFTER)]);
      const { createAvatar } = await load;
      if (gone) return;
      const body = await createAvatar(box, {
        reducedMotion: reduced,
        onPick: m => now.current.onPick(m),
        onTurnStart: () => { if (drawn) setSettled(null); },
        onHead: head,
        onSettle: s => { head(s); if (drawn) setSettled(s); },
        // iPhone は、裏にいる間に 3D を片付けることがある。何度でも作り直すが、作り直してすぐにまた失われたら、静止画のままにする
        onLost: () => { if (gone) return; end(); if (shownAt && (!again || performance.now() - shownAt > 5000)) setAgain(again + 1); },
        onMove: () => {
          // 最初の1枚が描けたら、入れ替える（静止画が光っている間は、終わるまで待つ）
          if (!drawn) { drawn = true; timer = window.setTimeout(show, Math.max(0, flashUntil.current - performance.now())); }
          callouts.current?.follow();
        },
      });
      if (gone) { body.dispose(); return; }
      made = avatar.current = body;
      const { side, levels, palette, selected } = now.current;
      body.turnTo(side, true); body.setLevels(levels, palette, true); body.select(selected ?? null);
      if (document.visibilityState === 'hidden' || now.current.covered) body.pause();
    };
    start().catch((e: unknown) => { console.warn('3Dの体を読めませんでした。静止画で続けます', e); });
    return end;
  }, [reduced, again]);

  const levelsKey = JSON.stringify(p.levels), flashKey = p.flash?.key;
  useEffect(() => { avatar.current?.setLevels(now.current.levels, p.palette); }, [levelsKey, p.palette]);
  useEffect(() => { avatar.current?.turnTo(p.side); }, [p.side]);
  useEffect(() => { if (p.covered) avatar.current?.pause(); else avatar.current?.resume(); }, [p.covered]);
  useEffect(() => { avatar.current?.select(p.selected ?? null); }, [p.selected]);
  useEffect(() => {
    if (flashKey === undefined || !now.current.flash) return;
    if (live) avatar.current?.flash(now.current.flash.muscles); else flashUntil.current = performance.now() + FLASH_MS;
  }, [flashKey]);

  // ---- 静止画のとき: 裏返りが終わったら、数字を出す。横に払うと裏返る ----
  useEffect(() => {
    if (live || settled === p.side) return;
    const timer = setTimeout(() => setSettled(p.side), reduced ? 0 : FLIP);
    return () => clearTimeout(timer);
  }, [live, settled, p.side, reduced]);
  const swipe = useRef<{ x: number; y: number; done: boolean } | null>(null);
  const down = (e: PointerEvent) => { swipe.current = { x: e.clientX, y: e.clientY, done: false }; };
  const move = (e: PointerEvent) => {
    const s = swipe.current, dx = e.clientX - (s?.x ?? 0), dy = e.clientY - (s?.y ?? 0);
    if (!s || s.done || !e.buttons || Math.abs(dx) < 32 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    s.done = true; p.onSide(p.side === 'front' ? 'back' : 'front');
  };

  // ---- 引き出し線 ----
  const tip = useCallback<Tip>((muscle, hand) => (live && avatar.current ? avatar.current.anchor(muscle, hand) : stillTip(now.current.side, size)(muscle, hand)), [live, size]);
  const steady = settled === p.side, kept = useRef({ side: p.side, labels: p.labels ?? [] });
  if (steady) kept.current = { side: p.side, labels: p.labels ?? [] }; // 回っている間は、前の数字のまま消す

  const said = p.labels?.length ? `体の図。${p.labels.map(l => `${l.title} ${l.value}${l.unit ?? ''}`).join('、')}` : describeLevels(p.levels, p.palette);
  return (
    <div className={p.className} style={p.className ? undefined : { width: '100%', height: '100%' }} role="img" aria-label={said}>
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        <div onPointerDown={down} onPointerMove={move} onClickCapture={e => { if (swipe.current?.done) e.stopPropagation(); }}
          style={{ ...COVER, touchAction: 'pan-y', opacity: live ? 0 : 1, visibility: live ? 'hidden' : 'visible', transition: live ? 'opacity .3s .35s, visibility 0s .65s' : 'none' }}>
          <StillBody levels={p.levels} palette={p.palette} side={p.side} onPick={p.onPick} selected={p.selected ?? null} flash={p.flash ?? null} asleep={live} />
        </div>
        <div ref={stage} style={{ ...COVER, opacity: live ? 1 : 0, pointerEvents: live ? 'auto' : 'none', transition: live ? 'opacity .35s' : 'none' }} />
        <Callouts ref={callouts} {...kept.current} size={size} shown={steady} tip={tip} />
      </div>
    </div>
  );
}
