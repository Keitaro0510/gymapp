// 種目のフォームを見る画面と、開くボタン。
// 上の6割は体が動く舞台（form-body.tsx。指で回す）、下はコツ・メモ・動画（縦に送る）。舞台は動かさないので、読んでいる間も体が見える
import { Fragment, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { MENU_PARTS, partOf } from '../coach/parts.ts';
import type { MenuPart } from '../coach/types.ts';
import { isSafeLink, youtubeSearchUrl } from '../exercise-detail.ts';
import { closeOverlay, openOverlay, overlayStore } from '../navigation.ts';
import type { Overlay } from '../navigation.ts';
import { Chip, GhostButton, Icon, PrimaryButton, Row, Sheet, SubPage, useAppState } from '../react/index.ts';
import type { IconName } from '../react/index.ts';
import { FormBody, NoBody } from './form-body.tsx';
import { FORM_LIST, chooseForm, formByName, formFor } from './index.ts';
import type { CueNo, FormInfo } from './types.ts';
import './form-page.css';

/** その画面が、すぐ下に開いていれば、閉じてそこへもどる。なければ開く（フォームと種目のページを行き来しても、画面が積み重ならない） */
function goTo(o: Overlay): void {
  if (JSON.stringify(overlayStore.get().at(-2)) === JSON.stringify(o)) closeOverlay(); else openOverlay(o);
}

/** 種目のフォーム（全画面）。3D の体が動いて見せる */
export function FormPage({ ex }: { ex: string }) {
  const named = formByName(ex);
  const [id, setId] = useState(() => formFor(ex)), [picking, setPicking] = useState(false), [cue, setCue] = useState<CueNo | 0>(0);
  const { exerciseInfos, partsByName } = useAppState();
  const mine = exerciseInfos.find(e => e.name === ex), parts = partsByName.get(ex);
  const info = FORM_LIST.find(f => f.id === id), chosen = info !== undefined && id !== named;
  const text = useRef<HTMLDivElement>(null);

  const choose = (next: string | null) => {
    chooseForm(ex, next === named ? null : next);
    setPicking(false);
    if ((next ?? named) === id) return;
    setId(next ?? named); setCue(0);
    text.current!.scrollTop = 0; // 替わったコツを、初めから読めるように
  };

  return (
    <SubPage bare title={ex} onClose={closeOverlay} className="form-page">
      {info ? <FormBody key={info.id} ex={ex} info={info} near={chosen} covered={picking} onCue={setCue} /> : <NoBody ex={ex} parts={parts} />}
      <div ref={text} className="form-text">
        {info ? <Points info={info} on={cue} /> : <>
          <p className="text-19 font-semibold break-keep"><Words of="この種目の動きは、まだありません" /></p>
          <p className="mt-1 text-15 break-keep text-ice"><Words of="近い動きを選ぶと、ここで見られます" /></p>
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

/** 「、」のあとで折れる文。Safari は、言葉の途中で折らない形（keep-all）のとき、「、」のあとでも折らないので、折ってよい所を入れる */
const Words = ({ of }: { of: string }) => <span>{of.split(/(?<=、)/).map((s, i) => <Fragment key={i}>{i > 0 && <wbr />}{s}</Fragment>)}</span>;

/** コツ（3つ。体がいましていることに合う1つが光る）と、よくある間違い */
function Points({ info, on }: { info: FormInfo; on: CueNo | 0 }) {
  return <>
    <h2 className="sr-only">コツ</h2>
    <ol className="form-cues">
      {info.cues.map((c, i) => <li key={c} className={on === i + 1 ? 'on' : ''}><b className="num" aria-hidden="true">{i + 1}</b><Words of={c} /></li>)}
    </ol>
    <h2 className="mt-5 text-13 text-mist">よくある間違い</h2>
    <ul className="form-bad">{info.mistakes.map(m => <li key={m}><Icon name="close" size={16} /><Words of={m} /></li>)}</ul>
  </>;
}

/** やり方のメモ（種目のページにあるものと同じ）。書きかえるのは種目のページ（onEdit で行く） */
function Memo({ notes, onEdit }: { notes: string; onEdit(): void }) {
  return (
    <button type="button" className="form-memo" onClick={onEdit}>
      <span className="flex items-center gap-1 text-13 text-mist">やり方のメモ<Icon name="edit" size={15} /></span>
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
    <Sheet open={open} onClose={onClose} className="form-pick" title="近い動きを選ぶ" footer={undo && <GhostButton onClick={() => onChoose(null)}>{undo}</GhostButton>}>
      {parts.filter(p => p.forms.length).map(p => (
        <section key={p.id} className="mb-5">
          <h3 className="mb-2 text-14 text-ice">{p.label}</h3>
          <div className="flex flex-wrap gap-2">{p.forms.map(f => <Chip key={f.id} selected={f.id === now} onClick={() => onChoose(f.id)}>{f.label}</Chip>)}</div>
        </section>
      ))}
    </Sheet>
  );
}

/** 「フォーム」の小さなボタン。種目の名前の横に置く */
export function FormButton({ ex, className = '' }: { ex: string; className?: string }) {
  return <GhostButton small icon="play" className={className} aria-label={`${ex}のフォームを見る`} onClick={() => goTo({ kind: 'form', ex })}>フォーム</GhostButton>;
}
