# 種目のフォーム（3Dの体が、正しい動きをくり返す）

種目の動きは、**進み具合 `u`（0 = 始めの姿勢、1 = 終わりの姿勢）を受け取って、体の置き方と器具を返す関数**1つ。
関節の角度を1つずつ決める必要はない。「足はここ・胴の傾きはこれだけ・バーはここ・肘はこっち」と書けば、膝・肘・肩の角度は計算で出る。

```ts
// moves/lateral-raise.ts（ダンベルサイドレイズ）の全部
const body = stand({ width: 0.28, out: 14, bend: 14, lean: 5, neck: -4 });   // 動かない所は、関数の外で1回だけ決める

export const at: Motion = u => ({
  ...body, blades: { back: 4, up: -2 },                                      // 肩甲骨
  arms: { upper: aside(mix(11, 85, u), mix(-10, 16, u)), bend: 16, toward: [0, 0, 1], turn: 90 },   // 左腕。右は左右対称になる
  gear: dumbbells,                                                           // 手の位置に、ダンベルを持たせる
});
```

| ファイル | 中身 | 種目を書くとき |
|---|---|---|
| `moves/<id>.ts` | 種目1つの動き（`at`） | **作る** |
| `list/<部位>.ts` | 一覧に出す名前・別名・見せる向き・時間・コツ・間違い | **1項目足す** |
| `SOURCES.md` | 見た資料と、使ったこと | **足す** |
| `motion.ts` | 動きを書く部品（3章） | 使う |
| `gear.ts`・`machines.ts` | 器具の形・体に合わせて組み立てるマシン（9章） | 使う |
| `rig.ts` | 体の置き方の型（`Pose`）と、関節の計算 | 使う・直さない |
| `check.ts`・`angles.ts` | 動きを数で確かめる（6章） | 使う・直さない |
| `skeleton.ts` | 骨組みの約束（関節の名前・位置） | 直さない |
| そのほか | 一覧の読み込み（`index.ts`）・画面・カメラ・器具の描画（`props.ts`）・体の太さ（`shape.ts`） | 触らない |

書く順番は5章。初めてなら、1〜3章をざっと読み、4章で自分の種目の型を決めてから、5章へ。

---

## 1. 座標・向き・角度

長さは **m**、角度は**度**。床が `y = 0`、体の正面が `+z`、**本人の左が `+x`**。

```
 上から見た図（見る人は、体の前にいる）        左の横から見た図（画像の「左から」）
           後ろ −z                                y
              |                                   |   1.72 頭のてっぺん
              |                                   |   1.39 肩の関節
  右 −x <-----+-----> 左 +x（本人の左）             |   1.12 へその上   0.89 股関節
              |                                   |   0.47 膝
           前 +z                     前 +z <-------+   0    床
```

- **左右**: 左の値だけを書く。右は、鏡に映した形になる。左右で違うときは `{ L: …, R: … }` と書く。`R` も実際の座標で書く（右手なら x は −）。片手の種目は、**左を動かす**（いつもの向きで、カメラの側に来る）
- **寝る・座る**: ベンチでも床でも、頭は `−z`、足は `+z`。座ると `+z` を向く
- **向き（`Vec3`）**: `[x, y, z]`。長さは気にしなくてよい。真下 `[0, -1, 0]`、前 `[0, 0, 1]`、外と下 `[1, -1, 0]`。**いつも、床に対する向き**（寝ていても、上は天井）
  - `aim(deg, out)` … 真下から、前（`+z`）へ上げた向き。0 = 真下、90 = 前、180 = 真上、−90 = 後ろ（あおむけなら、頭の方）。`out` は外へ開く角度
  - `aside(deg, front)` … 真下から、体の横へ上げた向き。90 = 床と平行、180 = 真上（あおむけなら、胸の前）。`front` は真横から `+z` へ寄せる角度（あおむけなら、足の方）

**体の寸法**（`rig.ts` の `SIZE`）: 上腕 0.278・前腕 0.244・太もも 0.420・すね 0.401。肩の関節どうしの間 0.33（肩の骨の端の間は約 0.40）、股関節どうしの間 0.17。
肩から握りの中心まで、腕をほぼ伸ばして（肘 9度）0.60。足の長さ 0.25、足首の高さ 0.07。立った股関節の高さ 0.887 が上限（これより高い所に腰を置くと、足が床に届かない）。

### 資料の言い方 → 書き方

| 資料の言い方 | 書き方 |
|---|---|
| 胴を45度前に倒す | `lean: 45`。0 = まっすぐ、90 = うつ伏せ、−90 = あおむけ |
| 背中を平らに・胸を張る・丸める | `spine: -4`（平ら）・`-8〜-16`（胸を張る）・`+`（丸める）。反らした分だけ、肩が後ろへ来る |
| 首をまっすぐ・前を見る | 胴の線にそろえるなら `neck: 0`。胴を倒したまま少し先を見るなら `-14` くらい。＋であごを引く（あおむけで、頭を台に付けるなら `4〜8`） |
| 膝を90度曲げる | まっすぐを 0 と数える。`stand({ bend: 90 })`。内側の角度で書いてあれば 180 から引く |
| 肘を90度曲げる | 腕を `bend` で書くときは、そのまま。手の行き先で書くときは、結果を表で見る（6章） |
| 腕を肩の高さまで横に上げる | `aside(85, 20)`。水平から下へ10度なら `aside(80, …)` |
| 手のひらを上・体の方・下に向ける | `turn: 0`・`90`・`180`（下の「腕」）。棒を握るなら `hold` の `style` |
| 肩甲骨を寄せる・下げる | `blades: { back: 10〜18, up: -4〜-8 }` |
| 肩を前へ出す・上へ伸ばす | `blades: { back: -6〜-12 }`・`{ up: 8〜10 }`（引く種目の、腕を伸ばした所） |
| 手首をまっすぐ・少し反らす | `wrist: 0`。バーを押す・担ぐ種目は `10〜20`（バーが、前腕の骨の真上に乗る） |
| 肩幅の1.5倍の手幅 | 解説の「肩幅」は、ふつう肩の骨の端の間（0.40）。掛けて `width: 0.60`。m で書いてあれば、そのまま |
| 上腕は胴から50度・肘は90度 | 手の位置に直すなら `armOf(body, { upper: …, bend: 90, toward: …, turn: … }, blades).state.grip`（`rig.ts`） |
| 足は肩幅・つま先は少し外 | `feet({ width: 0.38, out: 18 })`。腰幅は 0.26〜0.30 |

---

## 2. 体の置き方（`Scene`）の読み方

`at(u)` が返すもの。`hips`・`arms`・`legs` は必ず要る（`hips` と `legs` は、ふつう部品が作る）。

| 項目 | 中身 |
|---|---|
| `hips` | 骨盤（左右の股関節の真ん中）の位置。手で書かずに、`stand`・`lieOn`・`sitOn`・`fromHands` などに決めさせる |
| `lean` `turn` `tilt` | 骨盤の傾き: 前へ・左へ向く・左へ傾く |
| `spine` `side` `twist` | 背骨: 丸める＋／反る−・左へ曲げる・胸を左へひねる。`spine` は `[腰, みぞおちの裏, 胸]` に分けても書ける |
| `neck` `look` | 首: あごを引く＋／上を向く−・左を見る |
| `blades` | 肩甲骨 `{ up, back }`。腕を上げた分は自動で動くので、わざとすくめる・寄せる分だけ書く |
| `arms` | 腕（下の2通り） |
| `legs` | 脚（下の2通り） |
| `gear` | 器具の配列。手の位置で決まるもの（ダンベル・ロープ）は、`rig => [...]` と関数で書くと、解いた手 `rig.arm.L.grip`・`rig.arm.L.thumb` が使える |
| `touch` | 触れているはずの所 `{ part: 'back', gear: flat.name }`。寝る・座る・もたれる・ひざをつく種目では必ず書く（離れていないかを確かめるため）。床は `gear: '床'`。片側だけなら `side: 'R'`。`part` は `head neck back waist hips upperArm foreArm hand thigh knee shin foot` |

### 腕

**(1) 手の行き先で書く** … バー・取っ手・ロープ。手が決まった所にあるとき。横に長いバーは、`hold` が作ってくれる。

```ts
arms: hold(bar, { width: 0.75, elbow: [0, -1, 0], wrist: 20 })            // bar はバーの真ん中 [0, y, z]
arms: { grip: [0.28, 1.25, 0], thumb: [0, 0, 1], elbow: [0.5, 0, -1] }     // 1つずつ書く形
```

- `grip` … 握りの中心（手のひらの真ん中）の位置
- `thumb` … 握った棒の、親指の側の向き。左手なら、順手 `[-1, 0, 0]`・逆手 `[1, 0, 0]`・縦握り `[0, 1, 0]`（棒が前後に向くときは `[0, 0, 1]`）
- `elbow` … 肘を出す方。肩と手を結ぶ線のまわりの、どちら側に肘が来るか。**この線と同じ向きにすると、肘がどちらへも行けて、途中で裏返る**
- `r` … 握るものの半径（省くとバーの 0.014。ダンベル 0.015・懸垂の棒 0.016・ディップの棒 0.018・添えるだけの手は 0）。`close: 0.2` で手を開く

**(2) 上腕の向きと肘の曲げで書く** … ダンベルのように、手が自由なとき。

```ts
arms: { upper: aim(10, 9), bend: 90, toward: [0, 0, 1], turn: 0 }
```

- `upper` … 肩 → 肘の向き。`toward` … 肘を曲げると、手が近づいていく方
- `turn` … 前腕のひねり。**`0` では、手のひらが `toward` と同じ方を向く**。`90` は、そこから内へ4分の1（立って腕を下ろせば、手のひらが体の方）、`180` は反対向き

  | | `toward` | `turn` |
  |---|---|---|
  | カール（手のひらが上） | 前 `[0, 0, 1]` | 0 |
  | ハンマーカール・サイドレイズ（縦握り・手の甲が上） | 前 | 90 |
  | フライ（あおむけで、手のひらが向かい合う） | 内 → 上 | **0**（90 にすると、プレスの握りになる） |
  | プレスダウン・スカルクラッシャー（上から握る） | 前・頭の方 | 180 |
- 胸から見た向きで書きたいときだけ、`torso(body).dir(向き)` で床に対する向きに直す。`aim`・`aside` と8章の表の値は、寝る・前に倒れる種目でも、もう床に対する向きなので、そのまま使う（`dir` を通すと、あおむけのフライの腕が、頭の方へ伸びてしまう）
- 腕を下ろすだけなら `armsDown({ out: 9 })`。手をつくなら `touchAt(場所, 手のひらを向ける方, 親指の側, 肘を出す方)`

### 脚

- **足を置く**: `feet({ width, out, z, y, heel })`。`width` は左右の足の間、`out` はつま先の開き、`z` は足の真ん中の前後、`y` は台の高さ、`heel` はかかとを上げる角度。寝る種目は `z: 0.40〜0.42`、椅子に座る種目は `z: body.hips[2] + 0.42`（すねが、縦に近くなる）。左右で違う・板に置くときは `{ sole: [x, y, z], out, up, toe, knee }` をそのまま書く
- **足が浮く・ひざをつく**: `{ thigh: aim(80), bend: 90, ankle: -30 }`（太ももの向きと、膝の曲げ。`ankle` は＋でつま先を上げる）
- 板ごと足が動く種目（レッグプレス）は、`moving: true` を付ける

---

## 3. 部品（`motion.ts`）

| 部品 | いつ使うか | 目安の値 |
|---|---|---|
| `mix(a, b, u)` | a から b へ、まっすぐ。数でも位置でも | |
| `keys(u, [[0, a], [0.4, b], [1, c]])` | 途中の点を通る、なめらかな道。行きすぎない | 点は 3〜5つ。同じ種目の `keys` は、同じ `u` に点を置く |
| `stand({ width, out, bend, lean, spine, neck })` | 立つ・しゃがむ・前に倒れる。腰の位置は、つり合う所に自動で決まる | 立つ `bend: 8〜14`、軽く曲げる `20〜30`、しゃがむ `120` |
| 〃 `over: { point, z }` | 体のその点が、前後で `z` に来るように立つ | 担いだバー: `{ point: SPOT.barOnBack, z: 0 }` |
| `lieOn(面, { spine, neck })` | 面に、お尻と肩甲骨を付けて寝る | `lieOn(bench().back, { spine: -16 })` |
| `sitOn(ベンチ, { spine })` | 背もたれのある椅子・斜めの台に、背中とお尻を付けて座る | `sitOn(bench({ back: 30 }), { spine: -10 })` |
| `sitAt(座面, { lean, spine, z })` | 背もたれのない座面に座る | 股関節は、座面より 0.11 上 |
| `lieOnFloor()` | 床にあおむけ | |
| `kneel({ hip, lean, spine })` | 両ひざを床につく。`hip` はお尻が前へ出る角度 | 0 = ひざの真上にお尻 |
| `fromHands(腕, dir, 胴の形, 肘の曲げ, 肩甲骨)` | **手が動かない種目**の、腕を伸ばした所の胴。`dir` は手から見た肩の方 | ぶら下がる `[0, -1, 0]`、体を支える・床から引く `[0, 1, …]` |
| `shouldersAt(場所, 胴の形)` | 肩の真ん中をここに置く | 懸垂・ディップの、上と下 |
| `pinTorso(胴の形, 体の点, 場所, 関節)` | 体のこの点をここに置く | ヒップスラストの肩甲骨 `SPOT.bladeTips` |
| `reachTo(胴, start, dir, バー→腕, 肘の曲げ, 肩甲骨)` | **胴が動かない種目**の、腕を伸ばした所のバー | `start` は、肘がしっかり曲がる近い所から |
| `barOf(胴, 腕, 肩甲骨)` | 肘を止めて前腕だけを回す種目の、バーの真ん中 | 下から握る `turn: 0`、上から握る `turn: 180`。伸ばした所の `bend` は 9〜20 |
| `hold(バー, { width, style, elbow, wrist })` | 横に長いバーを両手で持つ | 下の表 |
| `torso(胴).at(点, 関節)`／`.dir(向き)` | 体の上の点・向きが、いまどこか | `torso(body).at(SPOT.barOnChest)` |
| `shoulderOf(胴, 上腕の向き, 肩甲骨)`（`rig.ts`） | 肩の関節の位置（左） | ダンベルを、肩の真上・真下に置くとき |
| `dumbbells` | 両手のダンベル | `gear: dumbbells`、台と一緒なら `gear: rig => [flat, ...dumbbells(rig)]` |

**体の上の点 `SPOT`**（バーの太さの分だけ、皮ふから離してある。バーの真ん中をここに置くと、ちょうど触れる）:
`barOnBack`（担ぐ）・`barOnChest`（ベンチプレス）・`barOnCollar`（鎖骨の下）・`barOnBelly`（へその上。関節 `'spine2'`）・`barOnHips`（足の付け根。`'pelvis'`）・`shoulders`・`bladeTips`。

**`hold` の値**（見本と、試して「確かめ」を通った形）:

| 種目の形 | `width` | `elbow` | `wrist` |
|---|---|---|---|
| 寝て押す | 0.75 | `[0, -1, 0]`（前腕が、床に垂直になる） | 20 |
| 座って押す（スミス） | 0.62〜0.68 | `[0〜0.1, -1, 0〜0.1]` | 14 |
| 立って頭の上へ押す | 0.52 | `[0.25, -1, 0.35]` | 18 |
| 上から引き下ろす・懸垂 | 0.62〜0.66 | `[0.1〜0.5, -1, 0]` | 0 |
| 前に倒れて引く | 0.54 | `[0.4, 0.6, -1]` | 0 |
| 縦の取っ手を、おなかへ引く（`style: 'neutral'`） | 0.13 | `[0.5, -0.6, -1]` | 0 |
| 床から引く（腕は伸ばしたまま） | 0.50〜0.52 | `[0.5, 0, -1]` | 0 |
| 下から握って巻く（`style: 'under'`） | 0.44 | `[0.1, -1, -0.5]` | 0 |
| 担ぐ | 0.76 | `[0.4, -1, -0.5]` | 20 |

---

## 4. 動きの型と、写して始める見本

まず、自分の種目がどの型かを決める。見本（`moves/`）か下の例を写して、数字を変えるのがいちばん早い。

| 型 | 見本 | 考え方 |
|---|---|---|
| A 胴を止めて、バーを押す・引く | `bench-press`・`lat-pulldown`、A2・A3 の例 | 胴を置く → 近い所（体に触れる所）と遠い所（`reachTo`）を決める → `mix` でつなぐ |
| B ダンベルを、腕の向きで動かす | `lateral-raise`・`dumbbell-curl` | `upper`・`bend`・`turn` を、始めと終わりで決める |
| C 担いで・立って、体が上下する | `squat` | `stand` の `bend` と `lean` を動かす。バーは体に付いてくる |
| D 床から引く | `deadlift` | バーの道を先に決め、腕を伸ばしたまま、胴を `fromHands` で置く |
| E 手が動かず、体が動く | E の例 | 上と下の肩の位置を決めて、`shouldersAt` |
| F 肘を止めて、前腕だけ回す | F・F2・F3 の例 | `barOf` で手の場所を出し、そこにバーを置く |
| G 左右で違う | G・G2 の例 | `{ L, R }` で、片方ずつ書く |
| H 台にもたれる・床で丸まる・ひざ立ち | H・H2・H3 の例 | 支えられている所を決めて、そのまわりに体を動かす（`pinTorso`・`lieOnFloor`・`kneel`） |
| I マシン | I の例 | `machines.ts` が返す動きを使い、角度の範囲と、足りない所だけを書く |

以下の例は、実際に動かして、6章の確かめを通した、出発点の形。`import` は省いてある。元は次のとおり（拡張子 `.ts` を付ける。型は `import type`）:

| 元 | 名前 |
|---|---|
| `../motion.ts` | 3章の部品と、型 `Motion` |
| `../math.ts` | 向きと位置の計算 `add`・`sub`・`scale`・`addScaled`（a に、向き d を t 倍して足す）・`norm`（長さを1に）・`dist`、回転 `qAxis(軸, 度)`・`qRot(回転, 向き)` |
| `../rig.ts` | `shoulderOf`・`armOf`・`SIZE`、型 `LegPlant`・`ArmReach`・`TorsoSpec` |
| `../gear.ts`・`../machines.ts` | 器具・マシン（9章） |
| `../skeleton.ts` | 型 `Vec3` |

```ts
// 例 A2: ベントオーバーロウ。前に倒れて立ち、腕を真下に伸ばした所から、へその上まで引く
const body = stand({ width: 0.33, out: 13, bend: 24, lean: 55, spine: -6, neck: -10 });
const blades = (u: number) => ({ back: mix(-6, 20, u), up: mix(0, -4, u) }), grip = (bar: Vec3) => hold(bar, { width: 0.54, elbow: [0.4, 0.6, -1] });
const low = reachTo(body, [0, 0.95, torso(body).at(SPOT.shoulders)[2]], [0, -1, 0], grip, 9, blades(0)), top = torso(body).at(SPOT.barOnBelly, 'spine2');
export const at: Motion = u => { const bar = mix(low, top, u); return { ...body, blades: blades(u), arms: grip(bar), gear: [barbell(bar)] }; };
```

```ts
// 例 A3: シーテッドロウ。座面・足の板・脚は rowSeat、柱とケーブルと重りは cableStation（machines.ts）が作る
const S = rowSeat(), sit = (u: number) => sitAt(S.seat, { lean: mix(6, -1, u), spine: mix(0, -6, u), neck: mix(-6, 1, u) });
const blades = (u: number) => ({ back: mix(-12, 18, u), up: mix(2, -6, u) }), grips = (at: Vec3) => hold(at, { width: 0.13, style: 'neutral', elbow: [0.5, -0.6, -1] });
const far = reachTo(sit(0), torso(sit(0)).at([0, 1.22, 0.2]), [0, 0, 1], grips, 9, blades(0)), near = torso(sit(1)).at([0, 1.17, 0.215], 'spine2');
const pull = (at: Vec3) => norm(sub(S.pulley, at)), tie = (at: Vec3) => addScaled(at, pull(at), 0.165);   // tie = 取っ手（長さ 0.165）と、ケーブルがつながる所
const station = cableStation(S.pulley, tie(far));
export const at: Motion = u => {
  const bar = mix(far, near, u);
  return {
    ...sit(u), blades: blades(u), legs: S.legs, arms: grips(bar), gear: [...S.gear, closeGrip(bar, pull(bar)), ...station(tie(bar))],
    touch: [{ part: 'hips', gear: 'シート' }, { part: 'foot', gear: '足の板' }],
  };
};
```

```ts
// 例 E: 懸垂。腕を伸ばした所の肩を fromHands で求め、あごが棒の上に出る所まで、肩を動かす
const Y = 2.3, rack = pullUpBar(Y), arms = hold([0, Y, 0], { width: 0.62, elbow: [0.5, -1, 0.1], r: 0.016 });
const blades = (u: number) => ({ up: mix(10, -8, u), back: mix(0, 16, u) });
const low = torso(fromHands(arms, [0, -1, 0], { lean: -2 }, 9, blades(0))).at(SPOT.shoulders);
export const at: Motion = u => ({
  ...shouldersAt(mix(low, [0, Y - 0.115, -0.16], u), { lean: mix(-2, -12, u), spine: mix(0, -11, u), neck: -5 }),
  blades: blades(u), arms, legs: { thigh: aim(-2, 2), bend: 78, ankle: -30 }, gear: [rack],
});
```

```ts
// 例 F: バーベルカール。ダンベルカールと同じ書き方で手の高さと前後を決め、そこにバーを置く（重りは小さめの、半径 0.14）
const body = stand({ width: 0.3, out: 14, bend: 10, lean: 3 }), blades = { back: 6, up: -2 };
export const at: Motion = u => {
  const bar = barOf(body, { upper: aim(mix(2, 12, u), 8), bend: mix(14, 130, u), toward: [0, 0, 1], turn: 0 }, blades);
  return { ...body, blades, arms: hold(bar, { width: 0.44, style: 'under', elbow: [0.1, -1, -0.5] }), gear: [barbell(bar, { plate: 0.14 })] };
};
```

```ts
// 例 F2: EZバーカール。握る所が斜めなので、バーも前腕と一緒に回す（EZ_GRIP に、握る所の場所と親指の向きがある）
const body = stand({ width: 0.3, out: 14, bend: 10, lean: 3 }), blades = { back: 6, up: -2 }, G = EZ_GRIP.wide;
export const at: Motion = u => {
  const front = mix(4, 12, u), bend = mix(14, 130, u), hand = barOf(body, { upper: aim(front, 5), bend, toward: [0, 0, 1], turn: 0 }, blades);
  const q = qAxis([1, 0, 0], 90 - front - bend), bar = sub(hand, qRot(q, [0, G.y, 0]));
  return { ...body, blades, arms: hold(hand, { width: G.x * 2, thumb: qRot(q, G.thumb), elbow: [0.3, -1, -0.5] }), gear: [ezBar(bar, q)] };
};
```

```ts
// 例 F3: スカルクラッシャー。上から握って、頭の方へ曲げる。例 F2 と同じ書き方で、バーを裏返し（270 - …）、親指を反対にする
const flat = bench(), body = lieOn(flat.back, { spine: -8, neck: 4 }), blades = { back: 8 }, G = EZ_GRIP.narrow;
export const at: Motion = u => {
  const front = mix(186, 188, u), bend = mix(14, 116, u), hand = barOf(body, { upper: aim(front, 2), bend, toward: [0, 0, -1], turn: 180 }, blades);
  const q = qAxis([1, 0, 0], 270 - front - bend), bar = sub(hand, qRot(q, [0, G.y, 0]));
  return {
    ...body, blades, legs: feet({ width: 0.5, z: 0.42, out: 18 }), arms: hold(hand, { width: G.x * 2, thumb: qRot(q, scale(G.thumb, -1)), elbow: [0.1, 1, 0.5] }),
    gear: [flat, ezBar(bar, q)], touch: [{ part: 'back', gear: flat.name }, { part: 'hips', gear: flat.name }],
  };
};
```

```ts
// 例 G: ブルガリアンスクワット。後ろ足は、甲を台に乗せる: up を下へ、つま先（toe）を後ろの 30度下へ向ける。knee で膝を前の下へ向ける（書かないと、膝が上を向く）
const box = crossBench({ z: -0.73 });   // 横向きに置いたベンチ
const rear: LegPlant = { sole: add(box.edge, [-0.11, 0.069, -0.04]), up: [0, -0.87, 0.5], toe: [0, -0.5, -0.87], out: 0, knee: [0, -0.7, 1] };
export const at: Motion = u => ({
  hips: [0, mix(0.85, 0.49, u), mix(-0.07, -0.16, u)], lean: mix(6, 20, u), spine: -4, neck: mix(0, -12, u), arms: armsDown({ out: 9, turn: 88 }),
  legs: { L: { sole: [0.1, 0, 0.16], out: 6 }, R: rear }, gear: rig => [box, ...dumbbells(rig)], touch: [{ part: 'foot', gear: box.name, side: 'R' }],
});
```

```ts
// 例 G2: ワンハンドダンベルロウ。右手と右ひざを台に。動かすのは左（カメラの側）。左手は、肩の真下から腰の横へ、弧を描いて上がる
const H = 0.43, flat = bench({ height: H, z: 0.82 }), body = { hips: [0.1, 0.87, -0.12] as Vec3, lean: 82, spine: -3, neck: -14 };
const low = add(shoulderOf(body, [0, -1, 0], { back: -6 }), [0.02, -0.6, 0]), pull = (u: number) => keys(u, [[0, low], [0.5, add(low, [0.03, 0.13, -0.2])], [1, add(low, [0.05, 0.36, -0.33])]]);
export const at: Motion = u => ({
  ...body, blades: { L: { back: mix(-6, 18, u), up: mix(0, -4, u) }, R: {} },
  arms: { L: { grip: pull(u), thumb: [0, 0, 1], elbow: [0.2, 1, -0.8], r: 0.015 }, R: touchAt([-0.08, H, 0.4], [0, -1, 0], [1, 0, 0.2], [-0.3, 0, -1]) },
  legs: { L: { sole: [0.26, 0, -0.18], out: 12 }, R: { thigh: aim(20), bend: 108, ankle: -45 } },
  gear: rig => [flat, dumbbell(rig.arm.L.grip, rig.arm.L.thumb)], touch: [{ part: 'knee', gear: flat.name, side: 'R' }, { part: 'hand', gear: flat.name, side: 'R' }],
});
```

```ts
// 例 H: ヒップスラスト。肩甲骨の下の端（bladeTips）を台の角に置いて、そのまわりに胴を起こす。
// 深く曲げた所では、バーが太ももに入るので、始めだけ腹の側へずらす
const box = crossBench({ height: 0.4, z: -0.145 }), [, HY, HZ] = SPOT.barOnHips, thick = BAR_PAD_R - 0.014;   // バーに巻いた筒の分だけ離す
export const at: Motion = u => {
  const body = pinTorso({ lean: mix(-41, -88, u), spine: mix(4, 0, u), neck: mix(16, 34, u) }, SPOT.bladeTips, add(box.edge, [0, 0, mix(0.01, -0.025, u)]));
  const bar = torso(body).at([0, HY + mix(0.05, 0, u), HZ + thick + mix(0.02, 0, u)], 'pelvis');
  return {
    ...body, legs: feet({ width: 0.36, z: 0.79, out: 18 }), arms: hold(bar, { width: 0.66, elbow: [1, -0.4, -0.6] }),
    gear: [box, barbell(bar, { pad: true })], touch: [{ part: 'back', gear: box.name }, { part: 'hips', gear: 'バーベル' }],
  };
};
```

```ts
// 例 H2: クランチ。骨盤は床に付けたまま（lieOnFloor の結果をそのまま使い）、背骨だけを丸める。手は、頭から見た場所（耳の横）に添える
const flat = lieOnFloor({ neck: 8 }), floor = mat(-0.4);
export const at: Motion = u => {
  const body = { ...flat, spine: [mix(0, 6, u), mix(0, 17, u), mix(0, 15, u)] as Vec3, neck: mix(8, 20, u) }, head = torso(body);
  return {
    ...body, legs: feet({ width: 0.3, z: 0.44, out: 10 }), gear: [floor], touch: [{ part: 'hips', gear: '床' }],
    arms: { grip: head.at([0.14, 1.6, -0.05], 'head'), thumb: head.dir([0, -1, 0], 'head'), elbow: head.dir([1, 0.2, 0], 'head'), close: 0.2, r: 0 },
  };
};
```

```ts
// 例 H3: アブローラー。ひざ立ちから体を倒し、腕が伸びる所までローラーを前へ出す（reachTo の始点は、肩の真下）
const grip = (at: Vec3) => hold(at, { width: 0.24, elbow: [0.4, 0.2, -1] });
export const at: Motion = u => {
  const body = kneel({ hip: mix(-4, 60, u), lean: mix(50, 76, u), spine: mix(34, 10, u), neck: -5 });
  const wheel = reachTo(body, [0, WHEEL_R, torso(body).at(SPOT.shoulders)[2]], [0, 0, 1], grip, 9);
  return { ...body, arms: grip(wheel), gear: [abWheel(wheel)], touch: [{ part: 'knee', gear: '床' }] };
};
```

```ts
// 例 I: レッグエクステンション。体・手足・器具・触れる所は、マシンが返す。角度の範囲（ここでは膝の曲げ）と、変えたい所だけを書く。
// 変える所がなければ、export const { at } = legExtension(); の1行でよい（省いた値は9章）
const M = legExtension({ from: 95, to: 6 });
export const at: Motion = u => ({ ...M.at(u), blades: { up: -3 } });
```

---

## 5. 種目を1つ足す手順

1. **数字をそろえる。** 始めと終わりの、胴の傾き・膝・肘・手の位置と幅を、信頼できる資料（資格団体・大学・専門家）から決める。資料は2つまで、`SOURCES.md` に、見たページと使ったことを書く（文は写さない。商品の名前は書かない）
2. **`u = 0` を決める。** その種目の始めの姿勢（バーを外して腕を伸ばした所・ぶら下がった所・座って構えた所）。下ろしてから上げる種目は、下りが行き・上りが戻り（`work: 'back'`）、上げて始まる種目は、上りが行き（`work: 'out'`）
3. **下書き。** 近い見本か、上の例を写して `moves/<id>.ts` を作る。`id` は英小文字とハイフン（8章の表）。まず始めと終わりだけを合わせ、途中はあとで見る
4. **見る。** 一覧に足す前でも、ファイルのまま描ける・確かめられる（部位の光は、一覧に足すと付く）
   ```sh
   node tools/forms/sheet.mjs src/forms/moves/pull-up.ts --us=0,1 --views=0,90,45/10 --out=<リポジトリの外のフォルダ>
   node tools/forms/check.mjs src/forms/moves/pull-up.ts
   ```
5. **一覧に足す。** `list/<部位>.ts` に1項目。部位は、`src/muscles.ts` の `DEFAULT_PARTS` の**主の筋肉**で決まる（デッドリフトは、主がお尻なので `legs.ts`）
   ```ts
   {
     id: 'pull-up', label: '懸垂', aliases: ['チンニング', 'プルアップ'],
     view: { yaw: 150, pitch: 3, zoom: 1 }, tempo: { out: 1.4, hold: 0.4, back: 2, rest: 0.5, work: 'out' },
     cues: ['…', '…', '…'], mistakes: ['…', '…'],
     load: () => import('../moves/pull-up.ts'),
   },
   ```
   - `label` … `DEFAULT_PARTS` の名前と、1字も違えない
   - `aliases` … 同じ動きの別名。全角と半角・大文字と小文字・空白・中黒・ハイフンの違いは書かなくてよい。ほかの種目ともまぎれる名前（「ロウ」など）は入れない。重なるとテストが落ちる
   - `view` … その種目の要点と、**主役の筋肉の光が見える向き**。`yaw` 0 = 正面、90 = 左の真横、180 = 真後ろ（−180〜180）。`pitch` は見下ろす角度（0〜45）。体の全体が入る大きさは自動で決まるので、ふつうは `zoom: 1`（スマホの大きさで重りが端で切れるときだけ、0.92〜0.94 くらいに少し引く。0.7〜1.6 の間）
   - `tempo` … 秒。行き（0 → 1）・止める・戻り・止める。力を出すほうが `work`。力を出すほうを 1.2〜1.6、もどすほうを 1.8〜2.2 にすると見やすい（行きと戻りは 0.6〜4、止めるは 0〜3）
   - `cues` は3つ、`mistakes` は1〜2つ。1つ25字まで（読点も数える）。動きを見ながら読んで、体が動く言葉にする。専門の言葉（回旋・伸展）や、当たり前のこと（呼吸をする）は書かない
6. **確かめる。** 次の「確かめ方」。通ったら、`npm run typecheck` と `npm test`

`u` は時間ではなく進み具合。動き出しと止まりのなめらかさは、画面の側（`clock`）が付けるので、`at` の中では付けない。
ベンチ・柱など動かないものは、`at` の外で1回だけ作る（中で作ると、毎コマ作り直しになる）。`reachTo` と `fromHands` は重いので、`at` の中では1つまで。

---

## 6. 確かめ方

### 絵で見る

```sh
node tools/forms/sheet.mjs squat                                   # 正面・左から・見本の向き × 始め・途中・終わり
node tools/forms/sheet.mjs squat --us=0,0.2,0.4,0.6,0.8,1          # 途中を細かく（必ず1回は見る）
node tools/forms/sheet.mjs squat --size=390x500 --views=45/8,120/10 # スマホの大きさで、向きをくらべる
node tools/forms/sheet.mjs squat --look=handL --zoom=6             # 手元を大きく。関節の名前は skeleton.ts（chest・footL・foreL など）
```

見る順番:
1. **種目が分かるか。** 名前を伏せて（`--blind`）、初めて見る人が言い当てられるか
2. **横から**: バーの道すじ・胴の傾き・背中の平らさ・足の裏・重さが足の真ん中に乗っているか
3. **正面から**: 膝とつま先の向き・前腕が縦か・手幅・左右の高さ
4. **途中**: 始めと終わりが正しくても、間で肘が回る・バーが体を通る・急に曲がることがある
5. **手元と、触れる所**: バーが手のひらに収まるか、台・胸・太ももに触れる所が、浮きすぎ・めり込みすぎでないか
6. **見本の向き**: 主役の光が見えるか、柱やプレートが体を隠さないか

### 数で見る

```sh
node tools/forms/check.mjs                              # 全部の種目。おかしい所の文だけ
node tools/forms/check.mjs squat                        # 文と、角度の表（始め・途中・終わり）
node tools/forms/check.mjs src/forms/moves/pull-up.ts   # 一覧に足す前の下書き
```

```
× 懸垂（pull-up）: 1件
    左右の上腕が、胸・背中に 4.1cm めり込む（u=0.52〜0.8。最大は u=0.66）
```

1/60 秒ごとに、次を見る。文が1つも出ないのが、できあがりの線（`npm test` でも、一覧の全部の種目を同じ道具で確かめる）。

| 見るもの | ここまでは、文が出ない（値は `check.ts` の `LIMIT`） |
|---|---|
| 手足が、行き先に届いているか | 0.5cm |
| 握り: 棒とのずれ・向き・すべり・棒の端からのはみ出し | 1cm・20度・2cm・1.5cm |
| 床や台に置いた足: 浮き・沈み・動き | 0.5cm |
| `touch` に書いた所の、すき間（お尻は、背もたれではなく座面から）・ついた手と膝のすべり | 2.5cm・2cm |
| 器具が体に入る深さ | かたい所 1.5cm・肉の厚い所 2cm・体を預けたクッション 4cm |
| 体どうし | 2cm（深く曲げた太ももと腹・わきは 3.5cm） |
| 手に持った器具が、ほかの器具・床に入る深さ | 1cm・0.5cm |
| ケーブルの端と、つながる器具のすき間 | 2cm |
| 関節の角度 | 人に無理のない範囲。肘 6〜155度・膝 6〜150度、手首 反り60・掌の側45（握っているとき）、前腕 −10〜190度、足首 曲げ42・伸ばし65、背中 反り35・丸め70 など |
| 動き | 1/60秒に 4.2cm まで。カクッとする所・裏返る所がない |
| 重心（自由な重りを持って、足だけで立つ種目） | 足の裏から 1cm |

**角度の表**は、資料の数字と見くらべる。読むときに気をつける所:
- 「胴の傾き」は、股関節と、胸の肩の高さの所を結ぶ線。`lean`（骨盤の傾き）とは、`spine` の半分だけ違う（`lean: 55`・`spine: -6` なら 52）
- 「前腕」で、握り違いが分かる。**逆手は 0〜40、順手は 85〜190**（縦握りは、腕を下ろした形で 65〜95）。バーの種目で順手と逆手を間違えても、絵では気づきにくい
- 手の行き先で書いたときは、伸ばした所の「肘の曲げ」が 6〜15 になっているか。伸ばした近くでは、手を 1cm 遠ざけるだけで、肘が 10度ほど伸びる

---

## 7. よくある失敗と直し方

**`check.mjs` の文**

| 文 | わけ | 直し方 |
|---|---|---|
| 手が、行き先に … 届かない | 行き先が、肩から 0.60 より遠い・腕のマシンで、肩甲骨を寄せたままにした | 腕を伸ばした所は、数字で書かずに `reachTo`・`fromHands` で求める。マシンは9章の例 4 |
| 足が、行き先に … 届かない・足が浮いている | 腰が高すぎる・足が横に離れすぎ | 腰は 0.887 まで。足が腰の真下から離れているほど、低くする |
| 手が、…の握る所から … 離れる | 器具と手が、別の値で動いている | `hold(bar, …)` と `barbell(bar)` のように、同じ `bar` から作る |
| 手が、…の棒の端から … はみ出す | 棒の握れる所より、手幅が広い・手が端に寄っている | `width` を狭くする。短い取っ手は、握りの中心を棒の真ん中に |
| 手が、…の棒に沿って … すべる | 手幅を、動きの途中で変えた | `hold` の `width` は、始めから終わりまで同じ値に |
| 手（膝）が、…の上で … すべる | ついた手・ひざの行き先に、`u` が入っている | 台や床についた所は、`at` の外で1つに決める |
| 手の向きが、…の棒と … ずれている | `thumb` が、棒の向きと合っていない | 棒の向きに合わせる。ロープは `rope(結び目, rig.arm)` で、手のほうに合わせてもらう |
| 前腕を外へ（内へ）ひねりすぎ | 肘の向きと、握りの向きが合わない | 逆手なら `elbow` を下へ `[0.1, -1, -0.5]`、幅を少し広く。順手なら `elbow` を外へ |
| 手首を親指（小指）の側へ折りすぎ | 前腕と棒が、直角から離れている | 手幅か `elbow` を変えて、前腕を棒に直角に近づける |
| 上腕が、胸・背中に … めり込む | わきを閉めすぎ | `aim(…, 8〜10)` か、`elbow` の x を大きく。引く種目は、手を 2cm 前で止める |
| 前腕（手）が、腹・腰に … めり込む | 引きすぎ | `SPOT.barOnBelly` か、体の点で `[0, 1.13〜1.17, 0.21]`（縦の取っ手）で止める |
| 太ももが、…のクッションに めり込む | 座面が高い・前上がりすぎる | 足の裏が床に付く高さ（0.40〜0.43）に。`sitOn`・`sitAt` を使う |
| 「…」に体が触れるはずなのに、touch に書かれていない | `touch` がない | 触れる所を書く。名前は `flat.name` のように器具から取る |
| お尻が、触れているはずの…から … 離れている | 座る所より、腰が高い・前へ出ている | `hips` を数字で書かずに、`sitOn`・`sitAt` で座らせる |
| ケーブルの端が、どこにもつながっていない | ケーブルを、取っ手の輪ではなく、握りの中心に結んだ | 取っ手ごとの結び目へ（9章の `cableStation` の行） |
| 体を支えるものがない | 足も、握った動かない棒も、`touch` もない | ひざをつく種目は `touch: [{ part: 'knee', gear: '床' }]` |
| 重心が、足の裏から … 外れている | 重いものが、体から遠い | 重りを小さく（`{ plate: 0.14 }`）、バーを体の近くに、`lean` を変える |
| 逆だと、筋肉が、下ろすときに強く光る（`npm test` だけで出る） | `tempo.work` が逆 | 重り（なければ体）が上がるほうを書く。`u` = 0 → 1 で上がるなら `out` |
| 急に変わる（カクッとする・飛ぶ） | `keys` の点の置き方・伸ばしきった肘 | 同じ `u` に点をそろえて減らす。伸ばした所の肘を 14〜20 に |

避けられない文が残ったら、しきい値は変えず、わけを報告に書く。

**見え方**

| 見え方 | わけ | 直し方 |
|---|---|---|
| `reachTo` の答えがおかしい（体の後ろ・肘が曲がったまま） | `start` の所で、もう腕が伸びている | `start` を、肩のすぐ下・胸の上など、肘が深く曲がる所にする |
| 前腕が、下ろした所で傾く | `elbow` が外や後ろを向いている | 押す・引き下ろす種目は `[0, -1, 0]` に近づける。まだ傾くなら、手幅を変える |
| 途中で、肘がくるっと回る | `elbow` の向きが、肩と手を結ぶ線と重なった | 向きを、線から離す。始めと終わりで違う向きにするときは、`mix` でゆっくり変える |
| 立っているのに、腰が前へ出て、のけぞる | 背中のバーの分だけ、体が後ろへ傾いた | 担ぐ種目の立った所は `lean: 9` くらい |
| 立った所で、バーが太ももに入る | 腕を真下に下ろすと、手は太ももの中 | バーの `z` を、腰の `z` より 0.11 前に。カールの始めは、肘を14度曲げておく（上腕を前へ出しすぎると、バーが太ももから 8cm 以上離れて、不自然に見える） |
| ダンベルが太ももに当たる | 手のひらが前を向いていて、棒が横に長い | 始めは縦握り（`turn: 88`）にして、`u = 0.25` を過ぎてから回す |
| `barOf` の種目で、伸ばした所の肘が思ったより曲がる | 上腕を外へ開いた分と、`hold` の幅が合わない | 幅の半分が肩（0.165）と同じくらいなら、`aim(6)` のように開かない |
| 肩が台に沈む | `blades.back` の寄せすぎ | ベンチの上では 18 まで |
| 胸を張ると、背中が台から浮く | `spine` だけを変えた | `lieOn`・`sitOn` に `spine` を渡す（お尻と肩甲骨の、両方が付く傾きを計算する） |
| 後ろ足の膝が、上や横を向く | `knee` を書いていない | 膝を向けたい方を `knee` に書く（例 G） |
| すくんだ肩に見える | 腕を上げた分は、もう自動で足されている | `blades.up` は 0〜8。上げる種目の終わりで、耳から離す |
| 背中が丸く見える | `lean` が深いのに、`spine` が 0 以上 | `spine: -3〜-6`、`neck: -10〜-14` くらい |
| 柱が体を隠す | ケーブル・マシンの柱は、体の前に立つ | 見せる向きを、110〜150（斜め後ろ）にする |
| 向きを決めたのに、光が見えない | 主役の筋肉が、裏側にある・腕に隠れる | 背中・お尻・ももの裏・ふくらはぎは 100〜150、肩は 20〜40 から見る |
| `lieOn` で例外になる | ベンチを、そのまま渡した | `lieOn` は面（`flat.back`）、`sitOn` はベンチ（`flat`） |

体・手の形（指・しわ・つぶれ）がおかしいときは、動きでは直さない。体のデータ（`src/avatar/README.md`）の側の話。

---

## 8. 39種目の表

数字は、試しに動かして、6章の確かめを通った値（出発点）。資料の数字があれば、そちらに合わせる（`view` だけは、この表を使う。描いて、光の見え方をくらべて決めたので）。

- **見本・型** … 写して始めるもの（A〜I は、4章の型と例）
- **力・向き** … `tempo.work`（`out` = 行き、`back` = 戻りで力を出す）と、主役の光が見えた `view` の `yaw/pitch`
- `a → b` は、`mix(a, b, u)`（`u = 0` で a、1 で b）

### 胸（`list/chest.ts`）
| 種目 | id | 見本・型 | 力・向き | 体 | 腕・器具 | 気をつける所 |
|---|---|---|---|---|---|---|
| ベンチプレス | `bench-press` | **見本** A | back・135/26 | `lieOn(bench().back, { spine: -16 })` | `hold` 0.75・`barbell` | バーは、胸の下のほうと肩の真上を結ぶ弧 |
| スミスインクラインプレス | `incline-smith-press` | `bench-press`（9章の例 1） | back・50/12 | `sitOn(bench({ back: 30 }), { spine: -10 })` | `hold` 0.68・`wrist: 14`・`smithRack(下の z)`・`smithBar` | バーは**真上と真下だけ**（弧にしない）。下は `SPOT.barOnCollar`。その前後に、柱を合わせる |
| チェストプレス | `chest-press` | I（9章の例 4） | out・55/10 | `chestPress()` | マシンにふくまれる。`blades: { back: 14 → 0, up: -3 }` | 角度は肘の曲げ。始めが胸の前、終わりが伸ばした所。肩を前へ出さない |
| ペックデックフライ | `pec-deck-fly` | I | out・25/20 | `pecDeck()` | 〃。`blades: { back: 6 → 0, up: -3 }` | 角度は腕の開き。肘の曲げを変えない。手は水平な弧を通る |
| チェストディップ | `chest-dip` | E（懸垂の例） | back・60/5 | `fromHands(腕, [0, 1, 0.05], { lean: 12 })` → `shouldersAt`（棒の上 0.34・前 0.2、`lean: 36`） | `grip: [0.27, H, 0]`・`thumb: [0, 0, 1]`・`elbow: [0.6, 0, -1]`・`wrist: 15`・`r: 0.018`・`dipBars(H, 0.54)` | 下で胴を前へ倒す（立てたままだと、腕の種目に見える）。上腕が水平になるまで。膝は曲げて後ろへ |
| ダンベルベンチプレス | `dumbbell-bench-press` | `bench-press` | back・135/26 | `lieOn(bench().back, { spine: -14 })` | `grip` を `keys` で（上 x 0.19・肩から 0.60 → 下 x 0.35・肩から上 0.21・足の方へ 0.16）・`thumb: [-1, 0, -0.5]`・`dumbbells` | 上は狭く下は広い「ハ」の字。前腕は、いつも床に垂直。上でダンベルを当てない |
| ダンベルフライ | `dumbbell-fly` | 寝るのは `bench-press`、腕は `lateral-raise` | back・150/28 | 〃 | `upper: aside(166 → 88, 13)`・`bend: 20 → 26`・`toward: [-1 → 0, 1, 0]`・`turn: 0` | 肘を曲げ伸ばししない。手のひらは向かい合う（`turn: 90` は、プレスの握り） |

### 肩（`list/shoulders.ts`）
| 種目 | id | 見本・型 | 力・向き | 体 | 腕・器具 | 気をつける所 |
|---|---|---|---|---|---|---|
| スミスショルダープレス | `smith-shoulder-press` | `bench-press`（9章の例 1） | back・40/8 | `sitOn(bench({ back: 80 }), { spine: -8, neck: -3 })` | `hold` 0.62・`elbow: [0.1, -1, 0.1]`・`wrist: 14`・`smithRack`・`smithBar`。下は `torso(body).at([0, 1.48, 0.175])` | 始めは腕を伸ばした所。バーは顔のすぐ前を**まっすぐ**、あごの高さまで |
| ダンベルショルダープレス | `dumbbell-shoulder-press` | `dumbbell-bench-press` と同じ書き方 | out・30/8 | `sitOn(bench({ back: 80 }), { spine: -8 })` | `grip` を `keys` で（肩の場所 `shoulderOf(body, [1, 0, 0])` から見て、下 x 0.34・上 0.16・前 0.08 → 上 x 0.19・上 0.65・前 0.02）・`thumb: [-1, 0, 0]`・`elbow: [0, -1, 0]`・`dumbbells` | 前腕は縦。肘は真横より少し前。下は耳の高さ、上は腕が耳の横 |
| オーバーヘッドプレス | `overhead-press` | `squat` の立ち方＋A | out・30/6 | `stand({ bend: 7, spine: -6 → -4 })`、`lean` は `keys` で -4・-4・1・2、`neck` は -6・-12・0・2（`u` = 0・0.4・0.75・1） | `hold` 0.52・`elbow: [0.25, -1, 0.35]`・`wrist: 18`・`barbell`・`blades: { up: -2 → 8 }`。始めは `torso(…).at([0, 1.48, 0.14])` | バーは足の真ん中の上をまっすぐ。**顔と胴のほうが**後ろへよけて、額を過ぎたら戻る。腰を反らさない |
| ダンベルサイドレイズ | `lateral-raise` | **見本** B | out・25/8 | `stand` | `aside(11 → 85, …)`・`dumbbells` | 肩の高さまで。少し前寄りの面 |
| マシンラテラルレイズ | `machine-lateral-raise` | I | out・20/8 | `lateralRaise()` | マシンにふくまれる。`blades: { up: -3 }`（`back` は変えない） | 角度は腕を上げた角度。押し上げるのは手でなく、肘の外側。肩をすくめない |
| アップライトロウ | `upright-row` | A | out・25/8 | `stand({ width: 0.34, bend: 12, lean: 3 })` | `hold` 0.50・`elbow: [1, 0 → 0.5, -0.8 → 0]`・`barbell`。上は `torso(body).at([0, 1.19, 0.17])` | 肘が手より先に、高く上がる。手は、いつも肘より下。肘は肩の高さまで。手首を巻き上げない |
| フェイスプル | `face-pull` | A3 | out・132/10 | `stand({ bend: 14, lean: -3 })` | `rope(結び目, rig.arm)`・`cableStation([0, 1.68, 1.18], …)`・`thumb: [0, 1, 0.1] → [0.1, 0.35, -1]`・`elbow: [1, -0.7, -0.2] → [1, -0.3, -0.5]` | 手は耳の横（x 0.26・高さ 1.63・z 0.05）、肘は肩の高さで開く。上を向いた親指が、後ろを向く。結び目は、両手の真ん中から滑車の方へ `Math.sqrt(0.36 ** 2 - x ** 2)`（ひもの長さ 0.36） |
| ダンベルリアレイズ | `dumbbell-rear-raise` | `lateral-raise` | out・130/26 | `stand({ width: 0.34, bend: 24, lean: 75, spine: -4, neck: -10 })` | `aside(-4 → 88, 0)`・`bend: 18`・`toward: [0, -0.7, 1]`・`turn: 90 → 58`・`dumbbells` | 胴を起こさない。腕は肩の真横へ（お尻の方へ流れない）。手は肘より少し低い。肩甲骨を寄せすぎない |

### 背中（`list/back.ts`。デッドリフトだけ `list/legs.ts`）
| 種目 | id | 見本・型 | 力・向き | 体 | 腕・器具 | 気をつける所 |
|---|---|---|---|---|---|---|
| ラットプルダウン | `lat-pulldown` | **見本** A | out・145/10 | `sitAt(latMachine(…).seat, { lean: -7 → -9 })` | `hold` 0.66・`latBar`・`cable`・`weight` | 後ろへ倒れて引かない。肘は体の横へ |
| シーテッドロウ | `seated-row` | A3（上の例） | out・112/10 | `rowSeat()` ＋ `sitAt(…, { lean: 6 → -1, spine: 0 → -6 })` | `hold` 0.13・`closeGrip`・`cableStation` | 膝は軽く曲げたまま。胴の前後は小さく。みぞおちの下へ、まっすぐ水平に引く |
| スタンディングケーブルロウ | `standing-cable-row` | A3 | out・118/8 | `stand({ width: 0.3, bend: 24, lean: 6 → 0, spine: -2 → -8 })` | 〃・`cableStation([0, 1.15, 1.2], …)`。引いた所は `torso(…).at([0, 1.13, 0.205], 'spine2')` | 胴を後ろへ倒して引かない。引いた所で、前腕とケーブルが1本の線 |
| 懸垂 | `pull-up` | E（上の例） | out・150/3 | `fromHands` → `shouldersAt` | `hold` 0.62・`pullUpBar` | あごが棒の上まで。棒は顔の前を通る。脚を振らない |
| ベントオーバーロウ | `bent-over-row` | A2（上の例） | out・62/11 | `stand({ bend: 24, lean: 55 })` | `hold` 0.54・`barbell` | 胴の角度を変えない。へその上へ。肘は後ろへ |
| ワンハンドダンベルロウ | `one-arm-dumbbell-row` | G2（上の例） | out・65/14 | `{ L, R }` | `bench`・`dumbbell` | 背中は床と平行で、ひねらない。手はまっすぐ上でなく、腰の横へ |
| デッドリフト | `deadlift` | **見本** D | out・115/10 | `fromHands(腕, [0, 1, …])` | `hold` 0.52・`barbell`（床の高さ `PLATE_R`） | バーは、すねと太もものすぐ前をまっすぐ |

### 腕（`list/arms.ts`）
| 種目 | id | 見本・型 | 力・向き | 体 | 腕・器具 | 気をつける所 |
|---|---|---|---|---|---|---|
| ダンベルカール | `dumbbell-curl` | **見本** B | out・32/10 | `stand` | `turn` を 90 から 0 へ回す・`dumbbells` | 肘の位置を保つ |
| ハンマーカール | `hammer-curl` | `dumbbell-curl` | out・40/8 | 〃 | `upper: aim(-2 → 8, 9)`・`bend: 8 → 132`・`turn: 88` のまま・`dumbbells` | 手首を回さない。それだけで、ダンベルカールと見分けがつく |
| EZバーカール | `ez-bar-curl` | F2（上の例） | out・35/8 | 〃 | `ezBar`・`EZ_GRIP.wide` | バーの曲がった所を握る。バーも一緒に回す |
| バーベルカール | `barbell-curl` | F（上の例） | out・35/8 | 〃 | `hold` 0.44・`style: 'under'`・`barbell(bar, { plate: 0.14 })` | 始めは、太ももの前にバー。重りは小さめに（大きいと、前へ倒れる重さになる） |
| トライセプスプレスダウン | `triceps-pushdown` | F（9章の例 2） | out・120/8 | `stand({ width: 0.3, out: 12, bend: 15, lean: 8, neck: -4 })` | `barOf(… upper: aim(6), bend: 100 → 9, turn: 180)`・`hold` 0.34・`elbow: [0.2, -1, -0.6]`・`cableBar`・`cableStation`（滑車は、始めのバーのほぼ真上） | 肘は体の横で止める。上腕を前後に動かさない |
| スカルクラッシャー | `skull-crusher` | F3（上の例） | back・120/18 | `lieOn(bench().back, { spine: -8 })` | `ezBar`・`EZ_GRIP.narrow` | 上腕は、真上より少し頭の側で止める。バーは額の少し後ろまで。上から握る |

### 脚（`list/legs.ts`）
| 種目 | id | 見本・型 | 力・向き | 体 | 腕・器具 | 気をつける所 |
|---|---|---|---|---|---|---|
| バーベルスクワット | `squat` | **見本** C | back・50/8 | `stand({ over })` | `hold` 0.76・`barbell` | バーは足の真ん中の上。太ももが床と平行より下まで |
| レッグプレス | `leg-press` | I | back・110/14 | `legPress({ to: 90 })` | マシンにふくまれる | 角度は膝の曲げ。始めが伸ばした所。お尻が座面から浮かない・膝を伸ばしきらない |
| ブルガリアンスクワット | `bulgarian-split-squat` | G（上の例） | back・55/8 | `hips` を直に書く | `armsDown`・`dumbbells`・`crossBench` | 前足に乗る。後ろの膝は、床のすぐ上まで |
| ルーマニアンデッドリフト | `romanian-deadlift` | `deadlift`・C | back・120/8 | `stand({ width: 0.28, out: 12, bend: 12 → 25, lean: 3 → 80, spine: -4, neck: 0 → -14 })` | `reachTo(body, [0, 0.95 → 0.72, z], [0, -1, 0], …, 8)`。`z` は `keys` で 0.108・0.085・0.06・0.035（`u` = 0・0.3・0.6・1）・`hold` 0.50・`barbell` | 膝はほとんど動かず、お尻が後ろへ。バーは足に沿って、膝の下 5〜10cm（すねの上のほう）まで |
| レッグエクステンション | `leg-extension` | I（上の例） | out・50/12 | `legExtension({ from: 95, to: 6 })` | マシンにふくまれる | 角度は膝の曲げ。上で止める。お尻を浮かせない |
| レッグカール | `leg-curl` | I | out・100/4 | `legCurl({ from: 8 })` | 〃 | 座って行う形。角度は膝の曲げ。太ももは上から押さえられている |
| ヒップスラスト | `hip-thrust` | H（上の例） | out・115/4 | `pinTorso(…, SPOT.bladeTips, …)` | `hold` 0.66・`barbell(bar, { pad: true })`・`crossBench` | 上で、肩から膝までが一直線。すねは床に垂直。腰を反らさない |
| カーフレイズ | `calf-raise` | C（9章の例 3） | out・140/6 | `stand({ …, y: 0.12, heel: -10 → 36, hips: 0.03 })` | `calfBlock()`。手は、前の棒に添える | 足の指の付け根だけを台に（`touch` に `foot`）。膝は伸ばしたまま。いちばん上で止める |

### 腹（`list/abs.ts`）
| 種目 | id | 見本・型 | 力・向き | 体 | 腕・器具 | 気をつける所 |
|---|---|---|---|---|---|---|
| クランチ | `crunch` | H2（上の例） | out・70/16 | `lieOnFloor` ＋ `spine` | 手は耳の横・`mat` | 腰は床に付けたまま。起き上がりすぎない（肩甲骨が浮くまで） |
| レッグレイズ | `leg-raise` | H2 | out・65/14 | `lieOnFloor({ neck: 6 })` | `legs: { thigh: aim(96 → 176, 2), bend: 8, ankle: -20 }`・手は体の横（`{ upper: [0.22, -0.16, 1], bend: 6, toward: [0, 1, 0], turn: 180, close: 0.1 }`）・`mat` | 床に寝る形（ぶら下がる形は、ふつう「ハンギングレッグレイズ」と呼び分ける）。腰が床から浮かない。足は、床に付く手前まで |
| アブローラー | `ab-wheel` | H3（上の例） | back・65/12 | `kneel` | `hold` 0.24・`abWheel` | 腕は伸ばしたまま。腰が落ちて反らない（`spine` を＋のまま） |

---

## 9. 器具（`gear.ts`・`machines.ts`）

形は「棒」と「箱」だけでできていて、描く側と、当たりを確かめる側が、同じデータを使う。大きさは本物に合わせてあるので、ふつうは**場所だけ**を渡す。

```sh
node tools/forms/sheet.mjs --gear --out=…                         # 全部の器具を、名前つきで並べる
node tools/forms/sheet.mjs --gear=fit フェイスプル --us=0,1 --out=…  # 体が入った仮の姿勢（tools/forms/gear-poses.ts の FITS。写して始めてよい）
```

- **`at`（場所）は、持つものなら握る所の真ん中、台なら上の面の真ん中。** 長さは m、角度は度
- **動かないものは、`at(u)` の外で1回だけ作る**（台・柱・マシンの部品）。手に持つものは、`at(u)` の中で `barbell(bar)` のように毎回呼んでよい（形は使い回されて、場所だけが変わる）
- 『 』は器具の名前。`touch` の `gear:` に書く名前で、コードでは `flat.name` のように器具から取る。同じ名前の器具を2つ置かない（`name` で変えられる）
- 面（`back`・`seat`・`top`・`face`）は、`lieOn`・`sitAt` にそのまま渡せる。中身は `point`（面の上の点）・`normal`（体の側）・`along`（頭の方か、体の前の方）
- 商品の名前は、器具の名前にも、文にも書かない

### 持つもの

| 関数（省いたときの値） | 引数 | 返すもの・握る所 | 使う種目 | 書き方 |
|---|---|---|---|---|
| `barbell(at, { plate: 0.225, pad: false, name })` | `plate` 重りの半径（0 で重りなし）。`pad: true` で、腰に当てる筒（半径 `BAR_PAD_R` = 0.045）が付く | 『バーベル』長さ 2.2・太さ 28mm・握れる幅 1.31。床に置くと、高さは `PLATE_R` = 0.225 | ベンチプレス・スクワット・デッドリフトなど | `barbell(bar)`・`barbell(bar, { plate: 0.14 })`・`barbell(bar, { pad: true })` |
| `ezBar(at, q)` | `q` 回転。握る所が斜めなので、前腕と一緒に回す | 『EZバー』長さ 1.2。握る所は `EZ_GRIP.wide`（手の間 0.33）と `EZ_GRIP.narrow`（0.25）。それぞれ、バーの真ん中からの `x`・`y` と、下から握るときの `thumb` | EZバーカール・スカルクラッシャー | 例 F2・F3 |
| `dumbbell(at, 棒の向き, name)` | 棒の向き = 手の `thumb` | 『ダンベル』長さ 0.29・握る幅 0.13 | ワンハンドダンベルロウ | `gear: rig => [dumbbell(rig.arm.L.grip, rig.arm.L.thumb)]` |
| `dumbbells`（`motion.ts`） | | 『左のダンベル』『右のダンベル』 | 両手のダンベルの種目 | `gear: dumbbells`・`gear: rig => [flat, ...dumbbells(rig)]` |
| `smithBar(at)` | 前後の位置は `smithRack` と同じにして、上下だけ動かす | 『スミスのバー』長さ 2.1・握れる幅 1.16 | スミスインクラインプレス・スミスショルダープレス | 下の例 1 |
| `cableBar(at, 0.5)` | 2つめは長さ | 『ケーブルのバー』。ケーブルは `at` の 0.05 上につなぐ | トライセプスプレスダウン | 下の例 2 |
| `latBar(at)` | | 『ラットバー』長さ 1.2（まっすぐな所は 0.92。その外は下へ曲がる）。ケーブルは 0.06 上 | ラットプルダウン | `moves/lat-pulldown.ts` |
| `closeGrip(at, ケーブルの方, 0.13)` | `at` 両手の真ん中。3つめは両手の間 | 『取っ手』縦に握る棒2本。ケーブルは `at` からケーブルの方へ 0.165 | シーテッドロウ・スタンディングケーブルロウ | 例 A3 |
| `handle(at, 棒の向き, ケーブルの方, name)` | | 『取っ手』片手用。ケーブルは同じく 0.165 | （39種目では使わない。片手で引く種目用） | `handle(rig.arm.L.grip, rig.arm.L.thumb, pull)` |
| `rope(結び目, rig.arm)` | 手の場所と向きは、解いた手をそのまま渡す | 『ロープ』。手の前で、握りの向きに曲がる。両手の間が広がるほど、結び目を手へ近づける（ひもの長さ 0.36） | フェイスプル | `gear: rig => [rope(knot, rig.arm), ...station(knot)]` |
| `abWheel(at)` | `at` 輪の真ん中。床の上なら、高さは `WHEEL_R` = 0.095 | 『ローラー』握れる所は、輪の両側（真ん中から 0.04〜0.17） | アブローラー | 例 H3 |

### 台と面

| 関数（省いたときの値） | 引数 | 返すもの・触れる面 | 使う種目 | 書き方 |
|---|---|---|---|---|
| `bench({ back: 0, height, tilt, z: 0, width: 0.3, length, depth: 0.34, name, bare })` | `back` 背もたれの角度（0 平ら・30 斜め・80 椅子）。`height` 座面の高さ（平ら 0.43・背もたれつき 0.41）。`tilt` 座面の前上がり（斜めのときだけ 4）。`z` お尻の前後。`length` 台か背もたれの長さ（1.22 か 0.82）。`depth` 座面の奥行き。`bare: true` で脚を描かない | 『ベンチ』。`back` 背中の面・`seat` お尻の面 | 寝て押す種目・スミスの2種目・ダンベルショルダープレス・スカルクラッシャー・ワンハンドダンベルロウ | `lieOn(bench().back)`・`sitOn(bench({ back: 30 }))` |
| `crossBench({ height: 0.43, z: 0, width: 0.3, length: 1.22, name })` | 横向きに置いた平らな台。`z` は台の真ん中 | 『ベンチ』。`top` 上の面・`edge` 体の側（＋z）の上の角 | ヒップスラスト（高さ 0.4）・ブルガリアンスクワット | 例 G・H |
| `calfBlock(0.12, 1.12, 0)` | 台の高さ・手を添える棒の高さ・台のうしろの角の `z` | 『カーフレイズの台』。`top`・`rail`（棒の真ん中。握れる幅 0.6） | カーフレイズ | 下の例 3 |
| `step(at, [0.6, 0.35], name)` | `at` 上の面の真ん中。2つめは [幅, 奥行き] | 『台』。`top` | （39種目では使わない。踏み台・ボックス） | `step([0, 0.3, 0.4])` |
| `mat(0, 1.9)` | 前後の位置・長さ | 『マット』幅 0.62。見た目だけなので、体は `lieOnFloor()`、`touch` は『床』と書く | クランチ・レッグレイズ | `mat(-0.4)` |

### 立つもの

| 関数（省いたときの値） | 引数 | 返すもの・握る所 | 使う種目 | 書き方 |
|---|---|---|---|---|
| `pullUpBar(2.3, 0)` | 棒の高さ・前後 | 『懸垂の棒』太さ 32mm（手の `r: 0.016`）・握れる幅 1.24 | 懸垂 | 例 E |
| `dipBars(1.3, 0.56, 0)` | 棒の高さ・2本の間・前後 | 『ディップの棒』太さ 36mm。左手は `{ grip: [0.28, 1.3, 0], thumb: [0, 0, 1], r: 0.018, … }` | チェストディップ | `dipBars(H, 0.54)` |
| `smithRack(z, 2.15)` | バーの通る前後の位置・高さ | 『スミスの柱』 | スミスの2種目 | 下の例 1 |
| `latMachine({ seat, thigh: { y, z }, pulley, column })` | `seat` 座面の高さ。`thigh` ももを押さえるパッドの、下の高さと前後。`pulley` 上の滑車。`column` 柱の前後（省くと `thigh.z + 0.42`） | 『マシン』。`seat` お尻の面・`stack` 重りの束の場所（持ち上がる分は `weight(M.stack, 高さ)`） | ラットプルダウン | `moves/lat-pulldown.ts` |
| `cableTower(滑車, 柱のある方, 2.25)` | | 『ケーブルの柱』 | （`cableStation` の中で使う） | |

### マシン（`machines.ts`）

体にぴったり合う寸法で組み立ててある。`legPress()` などが返すのは `{ at, chair }`。`at(u)` には、体・手足・器具・触れる所が全部入っている。`chair` は座る所（座り方を変えるときは `sitOn(M.chair, { … })`）。回る軸は、体の関節の位置に合わせてある。

| 関数と、省いたときの値 | 角度の意味（`from` = u 0 → `to` = u 1） | 触れる所（`touch` に入っている） | 使う種目 |
|---|---|---|---|
| `legPress({ from: 10, to: 92, width: 0.32, out: 12, high: 0 })` | 膝の曲げ。`width` 足の間・`out` つま先の開き・`high` 足を置く高さ（頭の方へ＋） | 背中・お尻『シート』、足『そり』 | レッグプレス（45度） |
| `legExtension({ from: 100, to: 8 })` | 膝の曲げ | 背中・お尻『シート』、すね『パッドの腕』 | レッグエクステンション |
| `legCurl({ from: 6, to: 100 })` | 膝の曲げ | 背中・お尻『シート』、すね『パッドの腕』、太もも『太もものパッド』 | レッグカール（座って行う形） |
| `chestPress({ from: 126, to: 12, width: 0.56 })` | 肘の曲げ。`width` 始めの握りの間（押すと 0.07 せまくなる） | 背中・お尻『シート』、握る所『押す腕』 | チェストプレス |
| `pecDeck({ from: 82, to: -9 })` | 腕の開き（0 = まっすぐ前、90 = 真横） | 背中・お尻『シート』、握る所『開く腕』 | ペックデックフライ |
| `lateralRaise({ from: 14, to: 88 })` | 腕を横へ上げた角度（0 = 真下、90 = 真横） | 背中・お尻『シート』、肘の外（`foreArm`）と握る所『上げる腕』 | マシンラテラルレイズ |
| `rowSeat({ knee: 26, lean: 0 })` | 動きではなく、低い座面と足の板。`knee` 膝の曲げ・`lean` 胴の傾き。返すのは `gear`（座面・枠・足の板）・`seat`・`body`・`legs`・`pulley`（滑車の場所） | 自分で書く: お尻『シート』、足『足の板』 | シーテッドロウ（例 A3） |
| `cableStation(滑車, 始めの結び目)` | 返る関数に、いまの**結び目**（取っ手とケーブルがつながる所）を渡すと、柱・ケーブル・重り（引いた分だけ上がる）になる。結び目は、`cableBar` なら `at` の 0.05 上、`closeGrip`・`handle` なら滑車の方へ 0.165、`rope` なら渡した点 | | ケーブルの種目 |

```ts
// 例 1: スミスマシン。柱は、バーを下ろす所の前後に合わせる。バーは上下だけに動く
const seat = bench({ back: 30 }), body = sitOn(seat, { spine: -10, neck: 4 }), blades = { back: 16, up: -4 };
const grips = (bar: Vec3) => hold(bar, { width: 0.68, elbow: [0, -1, 0], wrist: 14 });
const down = torso(body).at(SPOT.barOnCollar), up = reachTo(body, down, [0, 1, 0], grips, 9, blades), rack = smithRack(down[2]);
export const at: Motion = u => {
  const bar = mix(up, down, u);
  return { ...body, blades, legs: feet({ width: 0.5, z: body.hips[2] + 0.42, out: 18 }), arms: grips(bar), gear: [seat, rack, smithBar(bar)], touch: [{ part: 'back', gear: seat.name }, { part: 'hips', gear: seat.name }] };
};
```

```ts
// 例 2: ケーブル。始めの結び目（tie）で cableStation を作り、at の中では、いまの結び目を渡す
const body = stand({ width: 0.3, out: 12, bend: 15, lean: 8, neck: -4 }), blades = { up: -6, back: 4 }, tie = (bar: Vec3) => add(bar, [0, 0.05, 0]);
const barAt = (u: number) => barOf(body, { upper: aim(6), bend: mix(100, 9, u), toward: [0, 0, 1], turn: 180 }, blades), start = barAt(0);
const station = cableStation([0, 2.05, start[2] + 0.03], tie(start));   // 滑車は、始めのバーのほぼ真上
export const at: Motion = u => { const bar = barAt(u); return { ...body, blades, arms: hold(bar, { width: 0.34, elbow: [0.2, -1, -0.6] }), gear: [cableBar(bar), ...station(tie(bar))] }; };
```

```ts
// 例 3: カーフレイズ。台にはつま先だけを乗せ、手は前の棒に添える
const block = calfBlock();
export const at: Motion = u => ({
  ...stand({ width: 0.24, out: 8, bend: 7, y: 0.12, z: -0.02, heel: mix(-10, 36, u), hips: 0.03 }),
  arms: hold(block.rail, { width: 0.42, elbow: [0.4, -1, -0.4], wrist: 10 }), gear: [block], touch: [{ part: 'foot', gear: block.name }],
});
```

```ts
// 例 4: チェストプレス。マシンの動きに、変えたい所だけを上書きする。腕のマシンの握りは、肩甲骨がふつうの位置のときの肩に合わせて
// あるので、寄せたままだと、腕を伸ばした所で手が届かない。伸ばす終わりへ向けて 0 に戻す
const M = chestPress();
export const at: Motion = u => ({ ...M.at(u), blades: { back: mix(14, 0, u), up: -3 } });
```

### 部品から組み立てるとき

39種目には、上のものだけで足りる。ほかのマシンを作るときは、`machines.ts` の中の組み立て方を手本にする。

| 部品（省いたときの値） | 中身 |
|---|---|
| `lever(点の列, 軸の向き, 0.022, name)` | 回る腕。点の列は、軸の点から先まで（途中で曲げてよい） |
| `roller(at, 向き, 0.4, 0.055, name)`・`pad(at, 面の向き, 縦の向き, [0.3, 0.3, 0.07], name)` | 丸いパッド（長さ・半径）・平たいパッド（[幅, 縦, 厚み]。`face` = 当たる面） |
| `grip(at, 棒の向き, 0.14, name)`・`footPlate(at, 体の方, つま先の方, [0.6, 0.45], name)` | 握り・足の板（`face` = 足の裏の面） |
| `rails(から, まで, 0.7)`・`beam(から, まで, 0.07)` | 2本のレール・柱 |
| `stack(at, 1.5)`・`weight(at, 上がった高さ)`・`cable(から, まで)` | 重りの束（枠と、残る板）・持ち上がる板・ひも |
| `gear(name, [rod(…), box(…), strut(…)])` | 棒・箱・角材から、自分で形を作る。握ってよい棒は `{ hold: true }`、体が通りぬけてよい奥の柱は `{ ghost: true }`（当たりを確かめない。体の手前に来たら透ける） |
| `joined(name, …)`・`mirrored(器具)`・`mirrorParts(部品)` | いっしょに動くものを1つにまとめる・左から右を作る |
| `turned(器具, 軸の点, 軸の向き, 度)`・`put(器具, 場所, 回転)` | 軸で回す・置き場所を変える（どちらも、形を作り直さない） |

```ts
// 例 5: 回る腕。at の外で1つにまとめておき、at の中では回すだけ（軸は、体の関節の位置に置く）
const arm = joined('腕', lever([axle, tip], [1, 0, 0]), roller(tip));
const now = (deg: number) => turned(arm, axle, [1, 0, 0], deg);
```
