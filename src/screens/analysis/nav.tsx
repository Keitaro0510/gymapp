// 目次と、深さ。主役の線を過ぎたら、上に目次が出る。下へ送るほど、背景が深い青になる（グラフの色が、明るい地に負けないように）
import { useEffect, useRef, useState } from 'react';

const PLACES = [{ id: 'growth', label: '伸び' }, { id: 'volume', label: '量' }, { id: 'days', label: '頻度' }, { id: 'muscles', label: '部位' }, { id: 'total', label: '全期間' }] as const;
/** ここまで送ったら、目次を出す・いちばん深くなる（px） */
const SHOW = 420, DEEP = 560;

export function Nav() {
  const ref = useRef<HTMLElement>(null), depth = useRef<HTMLElement>(null);
  const [at, setAt] = useState<string | null>(null);
  useEffect(() => {
    const box = ref.current?.closest<HTMLElement>('.screen');
    if (!box) return;
    let frame = 0;
    const read = (): void => {
      frame = 0;
      const y = box.scrollTop;
      if (depth.current) depth.current.style.opacity = String(Math.min(1, Math.max(0, y / DEEP)));
      // 画面の上から3分の1の所にある場面
      const line = box.getBoundingClientRect().top + box.clientHeight / 3;
      const end = y + box.clientHeight >= box.scrollHeight - 4;
      const passed = [...box.querySelectorAll<HTMLElement>('[data-scene]')].filter(s => s.getBoundingClientRect().top <= line);
      setAt(y < SHOW ? null : (end ? PLACES[PLACES.length - 1]?.id : passed[passed.length - 1]?.dataset.scene) ?? null);
    };
    const onScroll = (): void => { frame ||= requestAnimationFrame(read); };
    read();
    box.addEventListener('scroll', onScroll, { passive: true });
    return () => { box.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, []);
  const go = (id: string): void => {
    const box = ref.current?.closest<HTMLElement>('.screen'), to = box?.querySelector(`[data-scene="${id}"]`);
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    if (id === 'growth') box?.scrollTo({ top: 0, behavior }); else to?.scrollIntoView({ behavior, block: 'start' });
  };
  return <>
    <div className="an-depth" aria-hidden="true"><i ref={depth} /></div>
    <nav ref={ref} className="an-nav" data-on={at !== null || undefined} aria-label="分析の目次">
      <div>{PLACES.map(p => <button key={p.id} type="button" aria-current={p.id === at || undefined} onClick={() => go(p.id)}>{p.label}</button>)}</div>
    </nav>
  </>;
}
