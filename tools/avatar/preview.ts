// 確かめ用のページの中身。window.avatar から、画面の外のスクリプトでも動かせる
import { createAvatar } from '../../src/avatar/avatar.ts';
import type { Avatar } from '../../src/avatar/avatar.ts';
import type { Muscle } from '../../src/muscles.ts';

const stage = document.getElementById('stage')!, bar = document.getElementById('bar')!, log = document.getElementById('log')!;
const events: string[] = [];
const say = (s: string) => { events.push(s); log.textContent = events.slice(-4).join(' / '); };
const mark = document.createElement('div'); mark.id = 'mark'; mark.hidden = true;
let marked: Muscle = 'chest';
let avatar: Avatar | null = null;
const place = () => {
  const a = avatar?.anchor(marked, 'left'); if (!a) return;
  mark.hidden = !a.visible; mark.style.transform = `translate(${a.x}px,${a.y}px)`;
};
async function start(): Promise<void> {
  avatar = await createAvatar(stage, {
    reducedMotion: new URLSearchParams(location.search).has('still'),
    onPick(m) { say(`押した: ${m}`); avatar?.select(m); if (m) { marked = m; place(); } },
    onTurnStart() { say('回り始め'); }, onSettle(s) { say(`止まった: ${s}`); }, onLost() { say('使えなくなった'); }, onMove: place,
  });
  stage.append(mark);
  avatar.setLevels({ chest: 1, delt_front: 0.7, triceps: 0.6, lats: 0.35, abs: 0.2 }, 'load');
}
const button = (label: string, run: () => void) => { const b = document.createElement('button'); b.textContent = label; b.onclick = run; bar.append(b); };
button('前', () => avatar?.turnTo('front'));
button('後ろ', () => avatar?.turnTo('back'));
button('負荷', () => avatar?.setLevels({ chest: 1, delt_front: 0.7, triceps: 0.6, lats: 0.35, abs: 0.2 }, 'load'));
button('回復', () => avatar?.setLevels({ chest: 0.1, delt_front: 0.2, delt_side: 0.6, delt_rear: 0.8, lats: 0.9, upper_back: 0.9, biceps: 0.7, triceps: 0.15, forearm: 0.8, abs: 0.6, glutes: 1, quads: 1, hamstrings: 0.9, calves: 1 }, 'recovery'));
button('自己ベスト', () => avatar?.flash(['chest', 'triceps']));
await start();
Object.assign(window, { avatar, events, restart: async () => { avatar?.dispose(); mark.remove(); await start(); Object.assign(window, { avatar }); } });
document.body.dataset.ready = '1';
