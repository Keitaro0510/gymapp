# 体の部品

画面で使うのは、次の2つ。three.js は `AvatarView` が後から読むので、画面の側は気にしなくてよい（`avatar.ts`・`body.ts`・`stage.ts` を画面から直接 import しない）。

## `<AvatarView levels palette side onSide onPick selected flash labels className>`（`avatar-view.tsx`）

今日の画面の体。最初に静止画を出し、3Dの用意ができたら入れ替える。3Dが使えなければ静止画のまま、同じように押せて、裏返せる。

- 大きさは `className`（例: `absolute inset-x-0 top-[72px] bottom-[96px]`）。体は、その中に収まる大きさで真ん中に出る。高さを決めないと、幅から高さが決まる
- `side` は画面が持つ。指で回すと、止まる向きが決まったところで `onSide` が呼ばれるので、その値に変える
- `onPick` は、体の中の、部位でない所では `null`。体の外では呼ばない
- `labels` は、大事な順に3つまで。左右の空いた所に出る。その向きから見えない部位の分は出ないので、`side` に合わせて渡す（`sideFor([部位])` で、見やすい向きが分かる）。`value` は数字、`unit` は小さく添える字
- 見えていない間（画面の外・アプリが裏）は、自分で止まる。`display: none` か、外せばよい（`visibility: hidden` だけだと、15秒ほど動き続ける）
- 画面の上の見出しと数字が重ならないように、置く場所の上を空ける

## `<AvatarStill levels palette side onPick flash className>`（`avatar-still.tsx`）

静止画だけの体。自己ベストの演出・ふり返りなど、3Dを読まない所で使う。

- `levels` を変えると、なめらかに光が変わる。短い間隔で変え続けてもついてくる（ふり返りの早送り）
- `flash={{ muscles, key }}` の `key` を変えるたびに、部位の中を光が走り抜けて、強く灯って戻る（約2.3秒）
- `preloadStill()`: 絵を先に読んでおく（約470KB）。自己ベストの演出の前などに呼んでおくと、すぐ光る。`AvatarView`・`AvatarStill` を一度出せば、自分で読む
- `describeLevels(levels, palette)`: 読み上げの文

## フォームの体（`form-stage.ts`）と器具（`props.ts`）

種目のフォームを見せる舞台。`src/forms/player.ts` だけが使う。three.js を読むファイルは、このフォルダの中だけに置く（画面からは、`three.ts` の `loadThree()` のあとに `import()` で読む）。

- 指1本で、横になぞると回り、縦で見下ろす角度が変わる。2本の指で、触った所を広げて（2.2倍まで）、そのままずらす。2回続けて押すと、初めの見え方にもどる
- 体に触れている間は、入れ物に `data-held` が付き、下の操作の帯は指を受けない（`form-page.css`）。2本めの指が帯に乗っても、広げられるように
- 確かめ: `tests/forms-touch.test.mjs`（触り方）・`tests/forms-pan.test.mjs`（ずらしても体が見える）は GPU なしで動く。本物の絵では `tools/forms/page-test.mjs`

## 作り直し

`body.glb` や見た目を変えたら、静止画も作り直す: `node tools/avatar/still.mjs`（[tools/avatar/README.md](../../tools/avatar/README.md)）
