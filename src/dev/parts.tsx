// 部品の一覧（開発用。npm run dev の /parts.html）。見た目と動きを1か所で確かめる
import '../styles/app.css';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { bannerStore, startHistory } from '../navigation.ts';
import { ConfirmHost } from '../react/confirm.tsx';
import {
  BigNumber, Chip, confirmDialog, Dial, Empty, ErrorBoundary, GhostButton, Icon, IconButton, NumberPad, PrimaryButton, Row, Screen, Section, Seg, SelectField, Sheet, SubPage,
  TextArea, TextField, toast, Toggle, Water, type IconName,
} from '../react/index.ts';
import { ICON_NAMES } from '../react/icons.tsx';
import { NoticeCard } from '../react/notice.tsx';
import { ToastHost } from '../react/toast.tsx';

const box: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' };
const Box = ({ children }: { children: ReactNode }) => <div style={box}>{children}</div>;
const Broken = (): ReactNode => { throw new Error('わざと失敗させた'); };

function Parts() {
  const [kg, setKg] = useState(47.5);
  const [reps, setReps] = useState(10);
  const [pad, setPad] = useState(false);
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [range, setRange] = useState<'week' | 'month' | 'year'>('month');
  const [part, setPart] = useState('胸');
  const [on, setOn] = useState(true);
  const [text, setText] = useState('');
  const [memo, setMemo] = useState('肩甲骨を寄せて、足で床を押す');
  const [total, setTotal] = useState(8432);
  const [sheet, setSheet] = useState<'' | 'short' | 'long' | 'nested'>('');
  const [page, setPage] = useState<'' | 'page' | 'bare'>('');
  const [level, setLevel] = useState(.5);
  return (
    <Screen title="部品の一覧" sub="開発用" right={<Seg label="体の向き" value={side} onChange={setSide} options={[{ value: 'front', label: '前' }, { value: 'back', label: '後ろ' }]} />}>
      <Section title="数字（Dial・NumberPad）" note="± は押し続けると速く進む。数字を押すと入力">
        <Dial label="重さ" unit="kg" value={kg} step={2.5} min={0} max={400} onChange={setKg} onTapNumber={() => setPad(true)} zeroText="自重" />
        <Dial label="回数" unit="回" value={reps} step={1} min={1} max={99} onChange={setReps} />
        <NumberPad open={pad} title="重さ" unit="kg" value={kg} decimals onDone={v => { setKg(v); setPad(false); }} onClose={() => setPad(false)} />
      </Section>
      <Section title="大きな数字（BigNumber）">
        <BigNumber value={total} unit="kg" className="demo-big" />
        <div><GhostButton small onClick={() => setTotal(v => v + 1375)}>増やす</GhostButton></div>
      </Section>
      <Section title="ボタン">
        <Box><PrimaryButton onClick={() => toast('記録しました')}>セットを記録</PrimaryButton><GhostButton onClick={() => toast('種目を消しました', { label: '元にもどす', onClick: () => toast('元にもどしました') })}>終わる</GhostButton>
          <PrimaryButton small icon="plus">足す</PrimaryButton><GhostButton small icon="play">フォーム</GhostButton><GhostButton small danger icon="trash">消す</GhostButton><PrimaryButton small disabled>押せない</PrimaryButton><IconButton name="more" label="ほかの操作" /></Box>
      </Section>
      <Section title="切り替え・札・入切" right={<Seg label="期間" value={range} onChange={setRange} options={[{ value: 'week', label: '週' }, { value: 'month', label: '月' }, { value: 'year', label: '年' }]} />}>
        <Seg wide label="期間（幅いっぱい）" value={range} onChange={setRange} options={[{ value: 'week', label: '週' }, { value: 'month', label: '月' }, { value: 'year', label: '年' }]} />
        <div style={{ height: 12 }} />
        <Box>{['おまかせ', '胸', '背中', '脚', '肩', '腕', '腹'].map(p => <Chip key={p} selected={p === part} onClick={() => setPart(p)}>{p}</Chip>)}</Box>
      </Section>
      <Section title="一覧の行（Row）" note="説明は、見出しの下に出る">
        <Row title="種目の管理" value="18種目" onClick={() => setPage('page')} />
        <Row title="休憩の終わりに音を鳴らす" sub="消音のときは鳴りません" value={<Toggle label="休憩の終わりに音を鳴らす" checked={on} onChange={setOn} />} />
        <Row title="ベンチプレス" sub="胸　補助: 肩（前部）・上腕三頭筋" value="65kg × 8" />
      </Section>
      <Section title="重ねて開く">
        <Box>
          <GhostButton small onClick={() => setSheet('short')}>短いシート</GhostButton><GhostButton small onClick={() => setSheet('long')}>長いシート</GhostButton>
          <GhostButton small onClick={() => setPage('bare')}>題のない全面</GhostButton>
          <GhostButton small onClick={() => { void confirmDialog({ title: '11月10日の記録を消しますか？', body: '4種目・12セットです。元にはもどせません。', ok: '消す', danger: true }).then(ok => toast(ok ? '消しました' : 'やめました')); }}>確かめる（消す）</GhostButton>
          <GhostButton small onClick={() => { void confirmDialog({ title: 'トレーニングを終わりますか？', ok: '終わる' }); }}>確かめる</GhostButton>
          <GhostButton small onClick={() => bannerStore.set({ msg: '通信できないため、送れていない変更が2件あります。この端末に残っていて、通信が戻ったら送ります。', actions: [{ label: 'もう一度送る', onclick() {}, primary: true }] })}>知らせ（通信）</GhostButton>
          <GhostButton small onClick={() => bannerStore.set({ msg: '別の端末の変更とぶつかったため、この端末の変更を保存していません。\n・種目: 別の端末で変更されています', actions: [{ label: 'サーバーの内容にする', onclick: () => bannerStore.set(null) }, { label: 'この端末の内容で上書き', onclick: () => bannerStore.set(null) }] })}>知らせ（競合）</GhostButton>
        </Box>
      </Section>
      <Section title="欄">
        <div style={{ display: 'grid', gap: 16 }}>
          <TextField label="種目の名前" value={text} onChange={setText} placeholder="例: ベンチプレス" error={text.length > 5 ? '5文字までにしてください' : null} note="あとから変えられません" />
          <SelectField label="主に使う部位" value={part} onChange={setPart} options={['胸', '背中', '脚'].map(v => ({ value: v, label: v }))} />
          <TextArea label="やり方のメモ" value={memo} onChange={setMemo} />
        </div>
      </Section>
      <Section title="水（Water）">
        <div style={{ position: 'relative', overflow: 'hidden', height: 160, borderRadius: 20, background: 'rgb(4 20 56 / .42)' }}><Water level={level} /></div>
        <Seg label="水の高さ" value={String(level)} onChange={v => setLevel(Number(v))} options={['0', '0.25', '0.5', '1'].map(v => ({ value: v, label: v }))} />
      </Section>
      <Section title="何もないとき（Empty）"><Empty title="まだ記録がありません" body="1回記録すると、ここに伸びが出ます" action={{ label: '記録を始める', onClick: () => toast('記録へ') }} /></Section>
      <Section title="描けなかったとき（ErrorBoundary）"><ErrorBoundary><Broken /></ErrorBoundary></Section>
      <Section title="絵（Icon）"><Box>{ICON_NAMES.map((n: IconName) => <span key={n} style={{ width: 62, textAlign: 'center', fontSize: 13 }}><span style={{ display: 'grid', placeItems: 'center' }}><Icon name={n} size={28} /></span>{n}</span>)}</Box></Section>

      <Sheet open={sheet === 'short'} onClose={() => setSheet('')} title="短いシート" footer={<PrimaryButton onClick={() => setSheet('')}>決める</PrimaryButton>}><p>下に引くか、外側を押すと閉じます</p></Sheet>
      <Sheet open={sheet === 'long' || sheet === 'nested'} onClose={() => setSheet('')} title="長いシート" footer={<PrimaryButton onClick={() => setSheet('nested')}>上にもう1枚</PrimaryButton>}>
        <TextField label="絞り込む" value={text} onChange={setText} />
        {Array.from({ length: 30 }, (_, i) => <Row key={i} title={`種目 ${i + 1}`} sub="胸" onClick={() => toast(`種目 ${i + 1}`)} />)}
      </Sheet>
      <Sheet open={sheet === 'nested'} onClose={() => setSheet('long')} title="2枚目"><p>閉じると、1枚目にもどります</p></Sheet>
      <SubPage open={page === 'page'} onClose={() => setPage('')} title="押した先" right={<IconButton name="plus" label="足す" />}>{Array.from({ length: 25 }, (_, i) => <Row key={i} title={`種目 ${i + 1}`} />)}</SubPage>
      <SubPage open={page === 'bare'} onClose={() => setPage('')} title="題のない全面" bare><div style={{ position: 'relative', height: '100%' }}><Water level={.7} /></div></SubPage>
    </Screen>
  );
}

startHistory(window);
const root = document.getElementById('root');
if (root) createRoot(root).render(<div className="app"><main className="app-main"><Parts /></main><NoticeCard /><ConfirmHost /><ToastHost /></div>);
Object.assign(window, { __started: true });
