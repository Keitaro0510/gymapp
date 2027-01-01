# 部品の使い方

画面からは `src/react/index.ts` だけを import します（`import { Screen, Sheet } from '../../react/index.ts'`）。
見た目の基準は `docs/superpowers/specs/2026-12-30-mock-a.html`（A「深い青」）。並べて見るには `npm run dev` で `/parts.html`、架空の記録でアプリを動かすには `/demo.html`。

## 画面を作るときの決まり

- タブの画面は `<Screen>`、押した先は `<SubPage>`、選ぶ・入力するものは `<Sheet>`。画面を開くのは `openOverlay(...)`、閉じるのは `closeOverlay()`、タブを変えるのは `goTab(...)`（`src/navigation.ts`）。端からの「戻る」は、部品が受けるので何もしなくてよい
- 開いているタブだけが置かれる。**離れると中の useState は消える**。続きを覚えておくものは、画面の外の store（`createStore`）か計算の側（`src/session.ts`・`src/settings.ts`）に持つ
- 記録・種目・同期の状態は `useAppState()` で読む。返るのはいつも同じ入れ物なので、`useMemo` の依存には `state` ではなく `state.workouts` のように中の項目を書く
- 色は `text-snow`（本文）・`text-ice`（明るい所の補足・単位）・`text-mist`（暗い所の補足）・`bg-well`（へこみ）・`bg-hot`（いま押すボタンと、効いている所だけ）。字は `text-13`〜`text-23`、数字は `num`（とても細い）に `text-[92px]` などで大きさ。13px より小さくしない
- 押せる所は 44px 以上（`button` は初めから 44px）。欄の字は 16px 以上。幅 360〜430px で横にはみ出さない。背の低い iPhone は `short:` で小さくする
- 動きは transform と opacity だけ。`Element.animate` を使うときは、`prefers-reduced-motion` を自分で見る
- `alert`・`confirm` は使わない。確かめは `confirmDialog`、短い知らせは `toast`。「回復しました」のように断定しない
- 休憩の時計のように、途中で画面が読み込み直されると困る所は、要素に `data-busy` を付ける（新しい版が来ても、勝手に読み込み直さなくなる）

## 枠

- `<Screen title sub right scroll>` … タブの1画面。右上に歯車（と、通信できないときのしるし）が自動で付く。`right` はその左に並ぶ。`scroll={false}` は、中身が縦に並ぶ箱になり、画面の高さにおさまる（今日・記録）。下のボタンは `mt-auto`
- `<SubPage title onClose right bare open>` … 右から入る全画面。`openOverlay` の画面では `onClose={closeOverlay}`。速く2回押した「もどる」の2回目は受けない（下の画面まで閉じない）。`bare` は題の帯なしの全面（ふり返り・フォーム）
- `<Sheet open onClose title footer label>` … 下から出るシート。下に引くか、外側を押すと閉じる（速く2回押したときに閉じないよう、開いてから0.4秒と、上の画面やシートを押して閉じてから0.4秒は、外側を押しても閉じない）。**いつも置いておき、`open` で開け閉めする**（`{open && <Sheet>}` にすると、閉じる動きが出ない）。いつも見せる下のボタンは `footer`。中で横になぞる部品には `data-base-ui-swipe-ignore="x"`
- **速く2回押したときの2回目**は、入れ替わって出てきた別のボタンには当たらない（`second-tap.ts`。`src/app.tsx` が1回だけ見張る）。0.4秒以内・30px 以内で、1回目に押したものがもうそこにないときだけ止めるので、となりのボタンを続けて押すのは、そのまま通る。どちらもボタンでないとき（ふり返りの画面を押してめくる）も止めない。画面ごとの手当てはいらない
- `<ErrorBoundary>` … 描けなかったときの案内。タブと重ねた画面には、もう付いている。3D など、だめでも画面を続けたい部品だけを囲むときに使う
- `<SettingsButton>` … 歯車。`Screen` がもう置いているので、ふつうは使わない
- `useActive()` … この画面がいま一番上か。`openOverlay` で開いた画面やシートが重なると false（画面の中だけで開くシートは数えない）。3D を止めるのに使う

## 押すもの・選ぶもの

- `<PrimaryButton icon small>` … だいだいの主ボタン。1つの画面に1つだけ
- `<GhostButton icon small danger>` … ふちだけのボタン。消すなど、もどせない操作は `danger`
- `<IconButton name label>` … 絵だけのボタン（44px）。`label` は読み上げの名前
- `<Seg value options onChange label wide>` … 2〜4つの切り替え（前／後ろ、週／月）
- `<Chip selected onClick>` … 札。部位・時間・種目など、並べて選ぶもの
- `<Toggle checked onChange label>` … 入・切。`<Row value={<Toggle …/>}>` のように置く

## 数字

- `<Dial value unit step min max onChange onTapNumber label zeroText>` … 大きな数字と ±。押し続けると速く進む。`zeroText="自重"` で 0 のときの字
- `<NumberPad open title value decimals onDone onClose unit>` … 数字の入力（シート）。`onDone` で値を受けて、`open` を false にする
- `<BigNumber value unit decimals className>` … 数えながら変わる数字。大きさは `className="text-[100px]"`
- `formatNumber(47.5)` … 画面に出す数字の形（`47.5`・`8,432`）

## 一覧・入力

- `<Section title note right>` … 見出しの付いたまとまり
- `<Row title sub value onClick danger>` … 一覧の1行。`onClick` があると山かっこが付く
- `<Empty title body action>` … 何もないとき。次にすることを `action` で示す
- `<TextField>`・`<TextArea>`・`<SelectField options>` … 字の欄・選ぶ欄。`label`・`value`・`onChange(文字)`・`note`・`error`

## そのほか

- `<Water level>` … 青い水。親を `relative overflow-hidden` にする。なめらかに動かすときは `ref` で受けて、`style` の `--level` を変える
- `<Icon name size>` … 線の絵。名前は `icons.tsx`。足すときはそこに1行足す
- `toast('保存しました', { label: '元にもどす', onClick })` … 上に短く出る知らせ
- `await confirmDialog({ title, body, ok: '消す', danger: true })` … 確かめの画面。`true` なら実行
- `installStore` … ホーム画面に追加できるときだけ、始める関数が入る（`src/navigation.ts`。Android の Chrome など。iPhone では null のまま）
- `useNow()` … 今日（日をまたぐと変わる）。`useNow(60_000)` … 今の時刻（1分ごと）
- `useStore(store)` … `createStore`・`src/navigation.ts` の入れ物を読む

## 画面のテスト（`tests/screens/`）

架空の記録（18種目・45回）と偽の Supabase で、アプリを本物のブラウザで動かします。本物には通信しません。`npm run test:screens`、1つだけなら `npm run test:screens -- log`。ほかの作業フォルダと同時に動かすときは `SCREENS_PORT` を変えます（開発サーバーは、その 1000 上を使う）。

```js
import { test, expect, open, goTab, expectTidy } from './app.mjs';

test('…', async ({ page, server }) => {
  await open(page, { tab: 'log' });                       // ログイン済み・2026年11月12日 19:30
  await expectTidy(page);                                 // はみ出し・字の大きさ・押せる大きさ
  server.offline = true;                                  // 圏外にする
  expect(server.tables.gym_workouts).toHaveLength(45);    // サーバーに入ったもの
});
```

- 画面ごとに `tests/screens/<画面>.spec.mjs` を足す。公開と同じ形のビルドで動く。アプリの中の関数を直接呼びたいときは `<名前>.dev.spec.mjs` にすると、開発サーバーで動く（`page.evaluate(() => import('/src/sync.ts'))`）
- 時計は 19:30 で止まっている。進めたいとき（休憩の時計など）は `test.use({ flowing: true })` と `page.clock.fastForward(ミリ秒)`
- 指の動きは `drag(page, [[x, y], …])`・`press(page, ボタン, ミリ秒)`。端末に保存した値は `stored(page, 'outbox')`
- `server.editElsewhere(表, id, 行)` … 別の端末が先に変えたことにする（競合）。`server.refuseNext` … 次の保存を断る
- 横に動かして見る所（札の列など）には `data-scroll-x` を付ける。付いていない所が右にはみ出すと `expectTidy` が失敗する
- 画面の誤り・知らない通信が1つでもあると失敗する。わざと起こすときは `test.use({ allowErrors: /…/ })`
