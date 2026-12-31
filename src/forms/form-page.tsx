// 種目のフォームを見る画面と、開くボタン。
// 上の6割は体が動く舞台（form-body.tsx。指で回す）、下はコツ・メモ・動画（縦に送る）。舞台は動かさないので、読んでいる間も体が見える
import { useState } from 'react';
import type { ReactNode } from 'react';
import { MENU_PARTS, partOf } from '../coach/parts.ts';
import type { MenuPart } from '../coach/types.ts';
import { isSafeLink, youtubeSearchUrl } from '../exercise-detail.ts';
import { MUSCLE_LABEL } from '../muscles.ts';
import { closeOverlay, openOverlay, overlayStore } from '../navigation.ts';
import type { Overlay } from '../navigation.ts';
import { Chip, GhostButton, Icon, PrimaryButton, Row, Sheet, SubPage, useAppState } from '../react/index.ts';
import type { IconName } from '../react/index.ts';
import { FormBody, NoBody } from './form-body.tsx';
import { FORM_LIST, chooseForm, formFor } from './index.ts';
import type { FormInfo } from './types.ts';
import './form-page.css';

/** その画面が、すぐ下に開いていれば、閉じてそこへもどる。なければ開く（フォームと種目のページを行き来しても、画面が積み重ならない） */
function goTo(o: Overlay): void {
  if (JSON.stringify(overlayStore.get().at(-2)) === JSON.stringify(o)) closeOverlay(); else openOverlay(o);
}

/** 種目のフォーム（全画面）。3D の体が動いて見せる */
export function FormPage({ ex }: { ex: string }) {
  const named = formFor(`${ex} `); // 名前だけで決まる動き（後ろに空白を付けると、自分で選んだ分には当たらず、名前の分だけに当たる）
  const [id, setId] = useState(() => formFor(ex)), [picking, setPicking] = useState(false), [rep, setRep] = useState(-1);
  const { exerciseInfos, partsByName } = useAppState();
  const mine = exerciseInfos.find(e => e.name === ex), parts = partsByName.get(ex);
  const info = FORM_LIST.find(f => f.id === id), chosen = info !== undefined && id !== named;

  const choose = (next: string | null) => {
    chooseForm(ex, next === named ? null : next);
    setPicking(false);
    if ((next ?? named) !== id) { setId(next ?? named); setRep(-1); }
  };

  return (
    <SubPage bare title={ex} onClose={closeOverlay} className="form-page">
      {info ? <FormBody key={info.id} ex={ex} info={info} near={chosen} covered={picking} onRep={setRep} /> : <NoBody ex={ex} parts={parts} />}
      <div className="form-text">
        {info ? <Points info={info} rep={rep} /> : <>
          <p className="text-19 font-semibold break-keep">この種目の動きは、準備中です</p>
          <p className="mt-1 text-15 break-keep text-ice">近い動きを選ぶと、ここで見られます</p>
          <PrimaryButton className="mt-5" onClick={() => setPicking(true)}>近い動きを選ぶ</PrimaryButton>
        </>}
        {mine && <Memo notes={mine.notes} onEdit={() => goTo({ kind: 'exercise', id: mine.id })} />}
        <div className="mt-6 flex flex-wrap gap-2">
          {isSafeLink(mine?.videoUrl) && <OutLink href={mine.videoUrl} icon="play">動画を開く</OutLink>}
          <OutLink href={youtubeSearchUrl(ex)} icon="search">YouTube で検索</OutLink>
        </div>
        {info && <div className="mt-5"><Row title="別の動きにする" sub={chosen ? `いまは「${info.label}」の動き` : 'この種目と違うとき'} onClick={() => setPicking(true)} /></div>}
      </div>
      <Picker open={picking} onClose={() => setPicking(false)} now={id} first={info?.part ?? (parts?.primary ? partOf(parts.primary) : null)} undo={chosen ? (named ? '元の動きにもどす' : '選んだ動きをはずす') : null} onChoose={choose} />
    </SubPage>
  );
}

/** コツ（3つ。1回くり返すごとに、1つずつ光る）と、よくある間違い */
function Points({ info, rep }: { info: FormInfo; rep: number }) {
  return <>
    <h2 className="sr-only">コツ</h2>
    <ol className="form-cues">
      {info.cues.map((c, i) => <li key={c} className={rep % info.cues.length === i ? 'on' : ''}><b className="num" aria-hidden="true">{i + 1}</b><span>{c}</span></li>)}
    </ol>
    <h2 className="mt-5 text-13 text-mist">よくある間違い</h2>
    <ul className="form-bad">{info.mistakes.map(m => <li key={m}><Icon name="close" size={16} />{m}</li>)}</ul>
  </>;
}

/** 自分のメモ。書きかえるのは種目のページ（onEdit で行く） */
function Memo({ notes, onEdit }: { notes: string; onEdit(): void }) {
  return (
    <button type="button" className="form-memo" onClick={onEdit}>
      <span className="flex items-center gap-1 text-13 text-mist">自分のメモ<Icon name="edit" size={15} /></span>
      <span className={notes ? 'whitespace-pre-wrap' : 'text-ice'}>{notes || 'メモを書く'}</span>
    </button>
  );
}

function OutLink({ href, icon, children }: { href: string; icon: IconName; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-small flex-1 px-3 whitespace-nowrap active:scale-95"><Icon name={icon} />{children}</a>;
}

/** 近い動きを選ぶシート。部位ごとに並べ、この種目の部位（first）を、いちばん上に置く。undo は、名前から決まる形にもどすボタンの字 */
function Picker({ open, onClose, now, first, undo, onChoose }: { open: boolean; onClose(): void; now: string | null; first: MenuPart | null; undo: string | null; onChoose(id: string | null): void }) {
  const parts = [...MENU_PARTS].sort((a, b) => Number(b.id === first) - Number(a.id === first)).map(p => ({ ...p, forms: FORM_LIST.filter(f => f.part === p.id) }));
  return (
    <Sheet open={open} onClose={onClose} title="近い動きを選ぶ" footer={undo && <GhostButton onClick={() => onChoose(null)}>{undo}</GhostButton>}>
      {parts.filter(p => p.forms.length).map(p => (
        <section key={p.id} className="mb-5">
          <h3 className="mb-2 text-14 text-ice">{p.label}</h3>
          <div className="flex flex-wrap gap-2">{p.forms.map(f => <Chip key={f.id} selected={f.id === now} onClick={() => onChoose(f.id)}>{f.label}</Chip>)}</div>
        </section>
      ))}
    </Sheet>
  );
}

/** 「フォーム」の小さなボタン。種目の名前の横に置く。動きが1つもないうちは出ない（開発中は、置き場所がわかるように出る） */
export function FormButton({ ex, className = '' }: { ex: string; className?: string }) {
  if (!FORM_LIST.length && !import.meta.env.DEV) return null;
  return <GhostButton small icon="play" className={className} aria-label={`${ex}のフォームを見る`} onClick={() => goTo({ kind: 'form', ex })}>フォーム</GhostButton>;
}
