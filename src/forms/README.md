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
| `motion.ts` | 動きを書く部品（この文書の「部品」） | 使う |
| `gear.ts` | 器具の形（この文書の「器具」） | 使う |
| `machines.ts` | マシン。体に合わせて組み立てて、体・手足・器具のそろった動きを返す | 使う |
| `rig.ts` | 体の置き方の型（`Pose`）と、関節の計算 | 使う・直さない |
| `skeleton.ts` | 骨組みの約束（関節の名前・位置） | 直さない |
| そのほか | 一覧の読み込み（`index.ts`）・画面・カメラ・器具の描画（`props.ts`）・体の太さ（`shape.ts`） | 触らない |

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
- **向き（`Vec3`）**: `[x, y, z]`。長さは気にしなくてよい。真下 `[0, -1, 0]`、前 `[0, 0, 1]`、外と下 `[1, -1, 0]`
  - `aim(deg, out)` … 体の前後の面で、真下から前へ上げた向き。0 = 真下、90 = 前、180 = 真上、−90 = 後ろ。`out` は外へ開く角度
  - `aside(deg, front)` … 体の横へ、真下から上げた向き。90 = 肩の高さ、180 = 真上。`front` は真横から前へ寄せる角度

**体の寸法**（`rig.ts` の `SIZE`）: 上腕 0.278・前腕 0.244・太もも 0.420・すね 0.401。肩の関節どうしの間 0.33（肩の骨の端の間は約 0.40）、股関節どうしの間 0.17。
肩から握りの中心まで、腕を伸ばして 0.60。足の長さ 0.25、足首の高さ 0.07。立った股関節の高さ 0.887 が上限（これより高い所に腰を置くと、足が床に届かない）。

### 資料の言い方 → 書き方

| 資料の言い方 | 書き方 |
|---|---|
| 胴を45度前に倒す | `lean: 45`。0 = まっすぐ、90 = うつ伏せ、−90 = あおむけ |
| 背中を平らに・胸を張る・丸める | `spine: -4`（平ら）・`-8〜-16`（胸を張る）・`+`（丸める）。反らした分だけ、肩が後ろへ来る |
| 首をまっすぐ・前を見る | 胴の線にそろえるなら `neck: 0`。胴を倒したまま少し先を見るなら `-14` くらい。＋であごを引く |
| 膝を90度曲げる | まっすぐを 0 と数える。`stand({ bend: 90 })`。内側の角度で書いてあれば 180 から引く |
| 肘を90度曲げる | 腕を `bend` で書くときは、そのまま。手の行き先で書くときは、結果を表で見る（「確かめ方」） |
| 腕を肩の高さまで横に上げる | `aside(85, 20)`。水平から下へ10度なら `aside(80, …)` |
| 手のひらを前・上／体の方／下 | `turn: 0`／`90`／`180`（腕を下ろすか、前へ曲げた姿勢で）。棒を握るなら `hold` の `style` |
| 肩甲骨を寄せる・下げる | `blades: { back: 10〜18, up: -4〜-8 }` |
| 肩を前へ出す・上へ伸ばす | `blades: { back: -6〜-10 }`・`{ up: 8〜10 }`（引く種目の、腕を伸ばした所） |
| 手首をまっすぐ | `wrist: 0`。バーを押す・担ぐ種目は `18〜24`（バーが、前腕の骨の真上に乗る） |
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
| `touch` | 触れているはずの所 `{ part: 'back', gear: flat.name }`。寝る・座る・もたれる種目では必ず書く（離れていないかを確かめるため）。`part` は `head neck back waist hips upperArm foreArm hand thigh knee shin foot` |

### 腕

**(1) 手の行き先で書く** … バー・取っ手・ロープ。手が決まった所にあるとき。横に長いバーは、`hold` が作ってくれる。

```ts
arms: hold(bar, { width: 0.75, elbow: [0, -1, 0], wrist: 20 })            // bar はバーの真ん中 [0, y, z]
arms: { grip: [0.28, 1.25, 0], thumb: [0, 0, 1], elbow: [0.5, 0, -1] }     // 1つずつ書く形
```

- `grip` … 握りの中心（手のひらの真ん中）の位置
- `thumb` … 握った棒の、親指の側の向き。左手なら、順手 `[-1, 0, 0]`・逆手 `[1, 0, 0]`・縦握り `[0, 1, 0]`（棒が前後に向くときは `[0, 0, 1]`）
- `elbow` … 肘を出す方。肩と手を結ぶ線のまわりの、どちら側に肘が来るか。**この線と同じ向きにすると、肘がどちらへも行けて、途中で裏返る**
- `r` … 握るものの半径（省くとバーの 0.014）。`close: 0.2` で手を開く

**(2) 上腕の向きと肘の曲げで書く** … ダンベルのように、手が自由なとき。

```ts
arms: { upper: aim(10, 9), bend: 90, toward: [0, 0, 1], turn: 0 }
```

- `upper` … 肩 → 肘の向き。`toward` … 肘を曲げると手が近づいていく方。`turn` … 前腕のひねり（0 = カールの上向き、90 = 縦握り、180 = 内へいっぱい）
- 寝る・前に倒れる種目は、`torso(body).dir(aside(…))` と書くと、胸から見た向きになる
- 腕を下ろすだけなら `armsDown({ out: 9 })`。手をつくなら `touchAt(場所, 手のひらを向ける方, 親指の側, 肘を出す方)`

### 脚

- **足を置く**: `feet({ width, out, z, y, heel })`。`width` は左右の足の間、`out` はつま先の開き、`z` は足の真ん中の前後、`y` は台の高さ、`heel` はかかとを上げる角度。左右で違う・板に置くときは `{ sole: [x, y, z], out, up, toe, knee }` をそのまま書く
- **足が浮く・ひざをつく**: `{ thigh: aim(80), bend: 90, ankle: -30 }`（太ももの向きと、膝の曲げ。`ankle` は＋でつま先を上げる）
- 板ごと足が動く種目（レッグプレス）は、`moving: true` を付ける

---

## 3. 部品（`motion.ts`）

| 部品 | いつ使うか | 目安の値 |
|---|---|---|
| `mix(a, b, u)` | a から b へ、まっすぐ。数でも位置でも | |
| `keys(u, [[0, a], [0.4, b], [1, c]])` | 途中の点を通る、なめらかな道。行きすぎない | 点は 3〜5つ。同じ種目の `keys` は、同じ `u` に点を置く |
| `arc(中心, 始点, 軸, 度)` | 弧の上の点 | マシンの腕の先 |
| `stand({ width, out, bend, lean, spine, neck })` | 立つ・しゃがむ・前に倒れる。腰の位置は、つり合う所に自動で決まる | 立つ `bend: 8〜14`、軽く曲げる `20〜30`、しゃがむ `120` |
| 〃 `over: { point, z }` | 体のその点が、前後で `z` に来るように立つ | 担いだバー: `{ point: SPOT.barOnBack, z: 0 }` |
| `lieOn(面, { spine, neck })` | 面に、お尻と肩甲骨を付けて寝る | `lieOn(bench().back, { spine: -16 })` |
| `sitOn(ベンチ, { spine })` | 背もたれのある椅子・斜めの台に、背中とお尻を付けて座る | `sitOn(bench({ back: 30 }))` |
| `sitAt(座面, { lean, spine, z })` | 背もたれのない座面に座る | 股関節は、座面より 0.09 上 |
| `lieOnFloor()` | 床にあおむけ | |
| `kneel({ hip, lean, spine })` | 両ひざを床につく。`hip` はお尻が前へ出る角度 | 0 = ひざの真上にお尻 |
| `fromHands(腕, dir, 胴の形, 肘の曲げ, 肩甲骨)` | **手が動かない種目**の、腕を伸ばした所の胴。`dir` は手から見た肩の方 | ぶら下がる `[0, -1, 0]`、体を支える・床から引く `[0, 1, …]` |
| `shouldersAt(場所, 胴の形)` | 肩の真ん中をここに置く | 懸垂・ディップの、上と下 |
| `pinTorso(胴の形, 体の点, 場所, 関節)` | 体のこの点をここに置く | ヒップスラストの肩甲骨 `SPOT.bladeTips` |
| `reachTo(胴, start, dir, バー→腕, 肘の曲げ, 肩甲骨)` | **胴が動かない種目**の、腕を伸ばした所のバー | `start` は、肘がしっかり曲がる近い所から |
| `barOf(胴, 腕, 肩甲骨)` | 肘を止めて前腕だけを回す種目の、バーの真ん中 | 下から握る `turn: 0`、上から握る `turn: 180` |
| `hold(バー, { width, style, elbow, wrist })` | 横に長いバーを両手で持つ | 下の表 |
| `torso(胴).at(点, 関節)`／`.dir(向き)` | 体の上の点・向きが、いまどこか | `torso(body).at(SPOT.barOnChest)` |
| `shoulderOf(胴, 上腕の向き, 肩甲骨)`（`rig.ts`） | 肩の関節の位置 | ダンベルを、肩の真上に置くとき |
| `dumbbells` | 両手のダンベル | `gear: dumbbells`、台と一緒なら `gear: rig => [flat, ...dumbbells(rig)]` |

**体の上の点 `SPOT`**（バーの太さの分だけ、皮ふから離してある。バーの真ん中をここに置くと、ちょうど触れる）:
`barOnBack`（担ぐ）・`barOnChest`（ベンチプレス）・`barOnCollar`（鎖骨の下）・`barOnBelly`（へその上。関節 `'spine2'`）・`barOnHips`（足の付け根。`'pelvis'`）・`forehead`（額。`'head'`）・`shoulders`・`bladeTips`。

**`hold` の値**（見本と、試した形）:

| 種目の形 | `width` | `elbow` | `wrist` |
|---|---|---|---|
| 寝て・座って押す | 0.74〜0.76 | `[0, -1, 0]`（前腕が、床に垂直になる） | 20 |
| 立って頭の上へ押す | 0.50 | `[0.25, -1, 0.35]` | 24 |
| 上から引き下ろす・懸垂 | 0.62〜0.66 | `[0.1〜0.5, -1, 0]` | 0 |
| 前に倒れて引く | 0.56 | `[0.4, 0.6, -1]` | 0 |
| 床から引く（腕は伸ばしたまま） | 0.50〜0.52 | `[0.5, 0, -1]` | 0 |
| 下から握って巻く（`style: 'under'`） | 0.42 | `[0.3, -1, -0.5]` | 0 |
| 担ぐ | 0.76 | `[0.4, -1, -0.5]` | 20 |

---

## 4. 動きの型と、写して始める見本

まず、自分の種目がどの型かを決める。見本（`moves/`）を写して、数字を変えるのがいちばん早い。

| 型 | 見本 | 考え方 |
|---|---|---|
| A 胴を止めて、バーを押す・引く | `bench-press`・`lat-pulldown` | 胴を置く → 近い所（体に触れる所）と遠い所（`reachTo`）を決める → `mix` でつなぐ |
| B ダンベルを、腕の向きで動かす | `lateral-raise`・`dumbbell-curl` | `upper`・`bend`・`turn` を、始めと終わりで決める |
| C 担いで・立って、体が上下する | `squat` | `stand` の `bend` と `lean` を動かす。バーは体に付いてくる |
| D 床から引く | `deadlift` | バーの道を先に決め、腕を伸ばしたまま、胴を `fromHands` で置く |
| E 手が動かず、体が動く | 下の例 | 上と下の肩の位置を決めて、`shouldersAt` |
| F 肘を止めて、前腕だけ回す | 下の例 | `barOf` |
| G 左右で違う | 下の例 | `{ L, R }` |
| H 台にもたれる・床で丸まる・ひざ立ち | 下の例 | `pinTorso`・`lieOnFloor`・`kneel` |
| I マシン | 下の例 | `machines.ts` が返す動きを使い、角度の範囲と、足りない所だけを書く |

以下の例は、実際に動かして確かめた、出発点の形（`import` は省いてある）。

```ts
// 例 E: 懸垂。腕を伸ばした所の肩を fromHands で求め、あごが棒の上に出る所まで、肩を動かす
const Y = 2.25, rack = pullUpBar(Y), arms = hold([0, Y, 0], { width: 0.62, elbow: [0.5, -1, 0.1], r: 0.016 });
const blades = (u: number) => ({ up: mix(8, -8, u), back: mix(-2, 16, u) });
const low = torso(fromHands(arms, [0, -1, 0], { lean: 2 }, 9, blades(0))).at(SPOT.shoulders);
export const at: Motion = u => ({
  ...shouldersAt(mix(low, [0, Y - 0.14, -0.17], u), { lean: mix(2, -12, u), spine: mix(0, -8, u), neck: -5 }),
  blades: blades(u), arms, legs: { thigh: aim(3, 2), bend: mix(12, 40, u), ankle: -30 }, gear: [rack],
});
```

```ts
// 例 F: バーベルカール。ダンベルカールと同じ書き方で手の高さと前後を決め、そこにバーを置く
const body = stand({ width: 0.28, out: 14, bend: 10, lean: 3 }), blades = { back: 6, up: -2 };
export const at: Motion = u => {
  const bar = barOf(body, { upper: aim(mix(10, 14, u), 8), bend: mix(14, 130, u), toward: [0, 0, 1], turn: 0 }, blades);
  return { ...body, blades, arms: hold(bar, { width: 0.42, style: 'under', elbow: [0.3, -1, -0.5] }), gear: [barbell(bar)] };
};
```

```ts
// 例 F2: EZバーカール。握る所が斜めなので、バーも前腕と一緒に回す（EZ_GRIP に、握る所の場所と親指の向きがある）
const body = stand({ width: 0.28, out: 14, bend: 10, lean: 3 }), blades = { back: 6, up: -2 }, G = EZ_GRIP.wide;
export const at: Motion = u => {
  const front = mix(10, 14, u), bend = mix(14, 130, u), hand = barOf(body, { upper: aim(front, 8), bend, toward: [0, 0, 1], turn: 0 }, blades);
  const q = qAxis([1, 0, 0], 90 - front - bend), bar = sub(hand, qRot(q, [0, G.y, 0]));
  return { ...body, blades, arms: hold(hand, { width: G.x * 2, thumb: qRot(q, G.thumb), elbow: [0.3, -1, -0.5] }), gear: [ezBar(bar, q)] };
};
```

```ts
// 例 G: ブルガリアンスクワット。後ろ足は、甲を台に乗せる: up を下、toe を後ろにし、knee で膝を下へ向ける（書かないと、膝が上を向く）
const box = crossBench({ z: -0.78 });   // 横向きに置いたベンチ
export const at: Motion = u => ({
  hips: [0, mix(0.85, 0.53, u), mix(0.03, -0.08, u)], lean: mix(8, 24, u), spine: -4, neck: mix(0, -12, u), arms: armsDown({ out: 9, turn: 88 }),
  legs: { L: { sole: [0.1, 0, 0.18], out: 6 }, R: { sole: [-0.1, 0.505, -0.66], up: [0, -1, 0], toe: [0, 0, -1], out: 0, knee: [0, -1, 0.4] } },
  gear: rig => [box, ...dumbbells(rig)], touch: [{ part: 'foot', gear: box.name, side: 'R' }],
});
```

```ts
// 例 G2: ワンハンドダンベルロウ。右手と右ひざを台に。動かすのは左（カメラの側）。腰が 0.887 より高いと、左足が届かない
const flat = bench({ z: 0.72 }), H = 0.43;
export const at: Motion = u => ({
  hips: [0.1, H + 0.45, -0.1], lean: 84, spine: -3, neck: -14, blades: { L: { back: mix(-8, 16, u) }, R: {} },
  arms: { R: touchAt([-0.1, H, 0.4], [0, -1, 0], [1, 0, 0.2], [-0.3, 0, -1]),
    L: { grip: mix([0.27, 0.36, 0.38], [0.31, 0.82, 0.1], u), thumb: [0, 0, 1], elbow: [0.3, 0.6, -1], r: 0.015 } },
  legs: { R: { thigh: [0, -1, 0.28], bend: 104, ankle: -45 }, L: { sole: [0.23, 0, -0.14], out: 12 } },
  gear: rig => [flat, dumbbell(rig.arm.L.grip, rig.arm.L.thumb)], touch: [{ part: 'knee', gear: flat.name, side: 'R' }, { part: 'hand', gear: flat.name, side: 'R' }],
});
```

```ts
// 例 H: ヒップスラスト。肩甲骨の下の端（bladeTips）を台の角に置いて、そのまわりに胴を起こす。
// 深く曲げた所では、バーが太ももに入るので、始めだけ腹の側へずらす
const box = crossBench({ height: 0.4, z: -0.145 }), [, HY, HZ] = SPOT.barOnHips, thick = BAR_PAD_R - 0.014;   // バーに巻いた筒の分だけ離す
export const at: Motion = u => {
  const body = pinTorso({ lean: mix(-46, -88, u), spine: mix(4, 0, u), neck: mix(16, 34, u) }, SPOT.bladeTips, add(box.edge, [0, 0, mix(0.01, -0.025, u)]));
  const bar = torso(body).at([0, HY + mix(0.05, 0, u), HZ + thick + mix(0.02, 0, u)], 'pelvis');
  return {
    ...body, legs: feet({ width: 0.36, z: 0.7, out: 18 }), arms: hold(bar, { width: 0.66, elbow: [1, -0.4, -0.6] }),
    gear: [box, barbell(bar, { pad: true })], touch: [{ part: 'back', gear: box.name }, { part: 'hips', gear: 'バーベル' }],
  };
};
```

```ts
// 例 H2: クランチ。骨盤は床に付けたまま（lieOnFloor の結果をそのまま使い）、背骨だけを丸める
const flat = lieOnFloor({ neck: 8 }), floor = mat(-0.4);
export const at: Motion = u => ({
  ...flat, spine: [mix(0, 8, u), mix(0, 22, u), mix(0, 20, u)], neck: mix(8, 20, u), legs: feet({ width: 0.3, z: 0.44, out: 10 }),
  arms: { upper: [0.55, 0.6, -0.5], bend: 128, toward: [-0.4, 0.6, -0.6], turn: 90, close: 0.2 }, gear: [floor], touch: [{ part: 'hips', gear: '床' }],
});
```

```ts
// 例 H3: アブローラー。ひざ立ちから体を倒し、腕が伸びる所までローラーを前へ出す（reachTo の始点は、肩の真下）
const grip = (at: Vec3) => hold(at, { width: 0.24, elbow: [0.4, 0.2, -1] });
export const at: Motion = u => {
  const body = kneel({ hip: mix(-4, 56, u), lean: mix(50, 80, u), spine: mix(34, 10, u), neck: -5 });
  const wheel = reachTo(body, [0, WHEEL_R, torso(body).at(SPOT.shoulders)[2]], [0, 0, 1], grip, 9);
  return { ...body, arms: grip(wheel), gear: [abWheel(wheel)] };
};
```

```ts
// 例 A2: ベントオーバーロウ。前に倒れて立ち、腕を真下に伸ばした所から、へその上まで引く
const body = stand({ width: 0.32, out: 14, bend: 32, lean: 66, spine: -6, neck: -16 });
const blades = (u: number) => ({ back: mix(-6, 18, u) }), grip = (bar: Vec3) => hold(bar, { width: 0.56, elbow: [0.4, 0.6, -1] });
const low = reachTo(body, [0, 0.9, torso(body).at(SPOT.shoulders)[2]], [0, -1, 0], grip, 9, blades(0)), top = torso(body).at(SPOT.barOnBelly, 'spine2');
export const at: Motion = u => { const bar = mix(low, top, u); return { ...body, blades: blades(u), arms: grip(bar), gear: [barbell(bar)] }; };
```

```ts
// 例 A3: シーテッドロウ。座面・足の板・脚は rowSeat、柱とケーブルと重りは cableStation（machines.ts）が作る
const S = rowSeat({ knee: 34 }), sit = (u: number) => sitAt(S.seat, { lean: mix(12, -4, u), spine: mix(4, -8, u), neck: mix(-8, 2, u) });
const blades = (u: number) => ({ back: mix(-10, 18, u), up: mix(2, -6, u) }), grips = (at: Vec3) => hold(at, { width: 0.13, style: 'neutral', elbow: [0.25, -0.5, -1] });
const far = reachTo(sit(0), torso(sit(0)).at([0, 1.2, 0.2]), [0, -0.1, 1], grips, 9, blades(0)), near = torso(sit(1)).at([0, 1.1, 0.2], 'spine2');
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
// 例 I: レッグエクステンション。体・手足・器具・触れる所は、マシンが返す。角度の範囲（ここでは膝の曲げ）と、変えたい所だけを書く
const M = legExtension({ from: 100, to: 8 });
export const at: Motion = u => ({ ...M.at(u), blades: { up: -3 } });
```

---

## 5. 種目を1つ足す手順

1. **数字をそろえる。** 始めと終わりの、胴の傾き・膝・肘・手の位置と幅を、信頼できる資料（資格団体・大学・専門家）から決める。資料は2つまで、`SOURCES.md` に書く
2. **下書き。** 近い見本か、上の例を写して `moves/<id>.ts` を作る。`id` は英小文字とハイフン（下の表）。まず始めと終わりだけを合わせ、途中はあとで見る
3. **見る。** 一覧に足す前でも、ファイルのまま描ける
   ```sh
   node tools/forms/sheet.mjs src/forms/moves/pull-up.ts --us=0,1 --views=0,90,45/10 --out=<リポジトリの外のフォルダ>
   ```
4. **一覧に足す。** `list/<部位>.ts` に1項目。部位は、`src/muscles.ts` の `DEFAULT_PARTS` の**主の筋肉**で決まる（デッドリフトは、主がお尻なので `legs.ts`）
   ```ts
   {
     id: 'pull-up', label: '懸垂', aliases: ['チンニング', 'プルアップ'],
     view: { yaw: 150, pitch: 8, zoom: 1 }, tempo: { out: 1.4, hold: 0.4, back: 2, rest: 0.5, work: 'out' },
     cues: ['…', '…', '…'], mistakes: ['…', '…'],
     load: () => import('../moves/pull-up.ts'),
   },
   ```
   - `label` … `DEFAULT_PARTS` の名前と、1字も違えない
   - `aliases` … 同じ動きの別名。全角と半角・大文字と小文字・空白・中黒・ハイフンの違いは書かなくてよい。ほかの種目ともまぎれる名前（「ロウ」など）は入れない。重なるとテストが落ちる
   - `view` … その種目の要点と、**主役の筋肉の光が見える向き**。0 = 正面、90 = 左の真横、180 = 真後ろ。体の全体が入る大きさは自動で決まる（`zoom: 1` のまま）
   - `tempo` … 秒。行き（0 → 1）・止める・戻り・止める。力を出すほうが `work`。力を出すほうを 1.2〜1.6、もどすほうを 1.8〜2.2 にすると見やすい
   - `cues`・`mistakes` … 1つ25字まで（読点も数える）。動きを見ながら読んで、体が動く言葉にする。専門の言葉（回旋・伸展）や、当たり前のこと（呼吸をする）は書かない
5. **確かめる。** 次の「確かめ方」。通ったら、`npm run typecheck` と `npm test`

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

`node tools/forms/check.mjs <id>` が、おかしな所の文（どこが・何に・どれだけ・どの `u` で）と、角度の表（始め・途中・終わり）を出す。表の数字を、資料の数字と見くらべる。`npm test` でも、一覧の全部の種目を確かめる。

---

## 7. よくある失敗と直し方

| 見え方 | わけ | 直し方 |
|---|---|---|
| 手がバーに届かない・腕が伸びきる | 行き先が遠い（肩から 0.60 まで） | 腕を伸ばした所は、数字で書かずに `reachTo`・`fromHands` で求める |
| `reachTo` の答えがおかしい（体の後ろ・肘が曲がったまま） | `start` の所で、もう腕が伸びている | `start` を、肩のすぐ下・胸の上など、肘が深く曲がる所にする |
| 前腕が、下ろした所で傾く | `elbow` が外や後ろを向いている | 押す・引き下ろす種目は `[0, -1, 0]` に近づける。まだ傾くなら、手幅を変える |
| 途中で、肘がくるっと回る | `elbow` の向きが、肩と手を結ぶ線と重なった | 向きを、線から離す。始めと終わりで違う向きにするときは、`mix` でゆっくり変える |
| 立っているのに、腰が前へ出て、のけぞる | 背中のバーの分だけ、体が後ろへ傾いた | 担ぐ種目の立った所は `lean: 9` くらい |
| 立った所で、バーが太ももに入る | 腕を真下に下ろすと、手は太ももの中 | バーの `z` を、腰の `z` より 0.11 前に。カールの始めは、上腕を前へ10度・肘を14度曲げておく |
| ダンベルが太ももに当たる | 手のひらが前を向いていて、棒が横に長い | 始めは縦握り（`turn: 88`）にして、上げながら回す |
| 肩が台に沈む | `blades.back` の寄せすぎ | ベンチの上では 18 まで |
| 胸を張ると、背中が台から浮く | `spine` だけを変えた | `lieOn`・`sitOn` に `spine` を渡す（お尻と肩甲骨の、両方が付く傾きを計算する） |
| 足が浮く・床に届かない | 腰が高すぎる | 腰は 0.887 まで。足が腰の真下から離れているほど、低くする |
| 後ろ足の膝が、上や横を向く | `knee` を書いていない | 膝を向けたい方を `knee` に書く（例 G） |
| すくんだ肩に見える | 腕を上げた分は、もう自動で足されている | `blades.up` は 0〜8。上げる種目の終わりで、耳から離す |
| 背中が丸く見える | `lean` が深いのに、`spine` が 0 以上 | `spine: -3〜-6`、`neck: -14` くらい |
| 途中で、カクッと曲がる | `keys` の点が、項目ごとに違う `u` にある・点が近すぎる | 同じ `u` に点をそろえ、減らす |
| 柱が体を隠す | ケーブル・マシンの柱は、体の前に立つ | 見せる向きを、90〜150（斜め後ろ）にする |
| `lieOn` で例外になる | ベンチを、そのまま渡した | `lieOn` は面（`flat.back`）、`sitOn` はベンチ（`flat`） |

体・手の形（指・しわ・つぶれ）がおかしいときは、動きでは直さない。体のデータ（`src/avatar/README.md`）の側の話。

---

## 8. 39種目の表

「見本・型」は、写して始めるもの（A〜H は、4章の型）。数字は、試しに動かして形になった値で、出発点。資料の数字があれば、そちらに合わせる。

### 胸（`list/chest.ts`）
| 種目 | id | 見本・型 | 体 | 腕・器具 | 気をつける所 |
|---|---|---|---|---|---|
| ベンチプレス | `bench-press` | **見本** A | `lieOn(bench().back)` | `hold`・`barbell` | バーは、胸の下のほうと肩の真上を結ぶ弧 |
| スミスインクラインプレス | `incline-smith-press` | `bench-press` | `sitOn(bench({ back: 30 }), { spine: -10 })` | `hold` 0.65〜0.75・`smithRack(z)`・`smithBar` | バーは**真上と真下だけ**（前後に動かさない）。`SPOT.barOnCollar` の前後の位置に、柱を合わせる |
| チェストプレス | `chest-press` | I | `chestPress({ from: 112, to: 12 })` | マシンにふくまれる | 角度は肘の曲げ。u=0 が胸の横、1 が伸ばした所なので、力を出すのは行き。握りは胸の真ん中の高さ。肩を前へ出さない |
| ペックデックフライ | `pec-deck-fly` | I | `pecDeck({ from: 92, to: -9 })` | 〃 | 角度は腕の開き。肘の曲げを変えない。手は水平な弧を通る |
| チェストディップ | `chest-dip` | E（懸垂の例） | `fromHands(腕, [0, 1, 0.1])` → `shouldersAt` | 縦握り `thumb: [0, 0, 1]`・`r: 0.018`・`dipBars` | 下で胴を 35 前へ倒す（倒さないと、腕の種目に見える）。上腕が水平になるまで。膝は曲げて後ろへ |
| ダンベルベンチプレス | `dumbbell-bench-press` | `bench-press` | `lieOn(bench().back)` | `grip` を `keys` で（上 x 0.19・下 x 0.35〜0.41）・`dumbbells` | 上は狭く下は広い「ハ」の字。前腕は、いつも床に垂直 |
| ダンベルフライ | `dumbbell-fly` | 寝るのは `bench-press`、腕は `lateral-raise` | 〃 | `upper: aside(172 → 84, 12)`・`turn: 90`・`toward: [-1 → 0, 1, 0]` | 肘は 16〜30 で、曲げ伸ばししない。手のひらは向かい合う。下で、上腕を水平より下げすぎない |

### 肩（`list/shoulders.ts`）
| 種目 | id | 見本・型 | 体 | 腕・器具 | 気をつける所 |
|---|---|---|---|---|---|
| スミスショルダープレス | `smith-shoulder-press` | `bench-press` | `sitOn(bench({ back: 78 }), { spine: -8 })` | `hold` 0.74・`smithRack`・`smithBar` | バーは顔のすぐ前を、まっすぐ上下（あごに当たらない前後の位置に）。u=0 が下 |
| ダンベルショルダープレス | `dumbbell-shoulder-press` | `dumbbell-curl` の器具、押し方は A | `sitOn(bench({ back: 80 }))` | `grip` を `keys` で（下 x 0.41・上 x 0.22）・`dumbbells` | 前腕は縦。下は耳から肩の高さ。上で、腕を耳の横へ |
| オーバーヘッドプレス | `overhead-press` | `squat` の立ち方＋A | `stand({ bend: 8, lean: 0 → 5 })` | `hold` 0.50・`wrist: 24`・`barbell` | 途中で顔をよける（`lean` −3・`neck` −14）。上では、バーが足の真ん中の上。腰を反らさない |
| ダンベルサイドレイズ | `lateral-raise` | **見本** B | `stand` | `aside`・`dumbbells` | 肩の高さまで。少し前寄りの面 |
| マシンラテラルレイズ | `machine-lateral-raise` | I | `lateralRaise({ from: 14, to: 88 })` | マシンにふくまれる | 角度は腕を上げた角度。押し上げるのは手でなく、肘の外側。肩をすくめない |
| アップライトロウ | `upright-row` | A | `stand({ bend: 12, lean: 5 })` | `hold` 0.44、`elbow` を外 `[1, 0.5, 0]` へ・`barbell` | 肘が手より先に、高く上がる。バーは体のすぐ前（z 0.125 → 0.165）。肘は肩の高さまで |
| フェイスプル | `face-pull` | A3 | `stand({ bend: 14, lean: -2 })` | `rope`・`cableStation` | 手は顔の横へ、肘は肩の高さで開く。`thumb` は、結び目から手へ向かう方（`sub(手, 結び目)`） |
| ダンベルリアレイズ | `dumbbell-rear-raise` | `lateral-raise` | `stand({ bend: 24, lean: 74, spine: -4, neck: -14 })` | `aside(6 → 86, 0)`・`toward: torso(body).dir([0, 1, 0])`・`dumbbells` | 胴を起こさない。肩甲骨を寄せすぎない。手は肩の真横へ |

### 背中（`list/back.ts`。デッドリフトだけ `list/legs.ts`）
| 種目 | id | 見本・型 | 体 | 腕・器具 | 気をつける所 |
|---|---|---|---|---|---|
| ラットプルダウン | `lat-pulldown` | **見本** A | `sitAt(latMachine(…).seat)` | `hold`・`latBar`・`cable` | 後ろへ倒れすぎない（胴 −8 → −19） |
| シーテッドロウ | `seated-row` | A3（上の例） | `rowSeat` ＋ `sitAt(…, { lean: 12 → -4 })` | `closeGrip`・`cableStation` | 膝は軽く曲げたまま。胴の前後は小さく。へその上へ引く |
| スタンディングケーブルロウ | `standing-cable-row` | A3 | `stand({ bend: 30, lean: 24 → 10 })` | `closeGrip`・`cableStation([0, 1, 1.35], …)` | 反動に見えないように、胴の動きは小さく |
| 懸垂 | `pull-up` | E（上の例） | `fromHands` → `shouldersAt` | `hold` 0.62・`pullUpBar` | あごが棒の上まで。棒は顔の前を通る。脚を振らない |
| ベントオーバーロウ | `bent-over-row` | A2（上の例） | `stand({ bend: 32, lean: 66 })` | `hold` 0.56・`barbell` | 胴の角度を変えない。へその上へ。肘は後ろへ |
| ワンハンドダンベルロウ | `one-arm-dumbbell-row` | G2（上の例） | `{ L, R }` | `bench`・`dumbbell` | 背中は床と平行で、ひねらない。手は腰の横へ（まっすぐ上でなく、少し後ろへ） |
| デッドリフト | `deadlift` | **見本** D | `fromHands(腕, [0, 1, …])` | `hold`・`barbell`（床の高さ `PLATE_R`） | バーは、すねと太もものすぐ前をまっすぐ |

### 腕（`list/arms.ts`）
| 種目 | id | 見本・型 | 体 | 腕・器具 | 気をつける所 |
|---|---|---|---|---|---|
| ダンベルカール | `dumbbell-curl` | **見本** B | `stand` | `turn: 88 → 0`・`dumbbells` | 肘の位置を保つ |
| ハンマーカール | `hammer-curl` | `dumbbell-curl` | 〃 | `turn: 88` のまま | 手首を回さない。それだけで、ダンベルカールと見分けがつく |
| EZバーカール | `ez-bar-curl` | F2（上の例） | 〃 | `ezBar`・`EZ_GRIP.wide` | バーの曲がった所を握る。バーも一緒に回す |
| バーベルカール | `barbell-curl` | F（上の例） | 〃 | `hold` `style: 'under'`・`barbell` | 始めは、太ももの前にバー |
| トライセプスプレスダウン | `triceps-pushdown` | F | `stand({ bend: 16, lean: 12 })` | `barOf(… upper: aim(6, 6), bend: 104 → 9, turn: 180)`・`hold` 0.34・`cableBar`・`cableStation([0, 2.05, 0.42], …)` | 肘は体の横で止める。柱が前に立つので、向きは 110〜140 |
| スカルクラッシャー | `skull-crusher` | F | `lieOn(bench().back, { spine: -8 })` | `barOf(… upper: [0, 1, -0.1〜-0.2], bend: 9 → 112, toward: [0, 0, -1], turn: 180)`・`ezBar` | 上腕は、真上より少し頭の側で止める。額の上か、少し後ろまで |

### 足（`list/legs.ts`）
| 種目 | id | 見本・型 | 体 | 腕・器具 | 気をつける所 |
|---|---|---|---|---|---|
| バーベルスクワット | `squat` | **見本** C | `stand({ over })` | `hold`・`barbell` | バーは足の真ん中の上。太ももが床と平行より下まで |
| レッグプレス | `leg-press` | I | `legPress({ from: 10, to: 92, width: 0.32, out: 12, high: 0 })` | マシンにふくまれる | 角度は膝の曲げ。u=0 が伸ばした所なので、力を出すのは戻り。お尻が座面から浮かない・膝を伸ばしきらない |
| ブルガリアンスクワット | `bulgarian-split-squat` | G（上の例） | `hips` を直に書く | `armsDown`・`dumbbells`・`crossBench` | 前足に乗る。後ろの膝は、床のすぐ上まで |
| ルーマニアンデッドリフト | `romanian-deadlift` | `deadlift`・C | `stand({ bend: 12 → 24, lean: 3 → 70, spine: -4 })` | `reachTo(… [0, -1, 0])`・`barbell` | 膝はほとんど動かず、お尻が後ろへ。バーは足に沿って、すねの真ん中まで（z 0.108 → 0.05） |
| レッグエクステンション | `leg-extension` | I（上の例） | `legExtension({ from: 100, to: 8 })` | マシンにふくまれる | 角度は膝の曲げ。上で止める。お尻を浮かせない |
| レッグカール | `leg-curl` | I | `legCurl({ from: 6, to: 100 })` | 〃 | 座って行う形。角度は膝の曲げ。太ももは上から押さえられている |
| ヒップスラスト | `hip-thrust` | H（上の例） | `pinTorso(…, SPOT.bladeTips, …)` | `hold` 0.66・`barbell(bar, { pad: true })`・`crossBench` | 上で、肩から膝までが一直線。すねは床に垂直。腰を反らさない |
| カーフレイズ | `calf-raise` | C | `stand({ y: 0.12, z: -0.02, bend: 5, heel: -14 → 40, hips: 0.03 })` | `calfBlock()`。手は `hold(台.rail, …)` で前の棒に添える | 足の指の付け根だけを台に。膝は伸ばしたまま。いちばん上で止める |

### 腹（`list/abs.ts`）
| 種目 | id | 見本・型 | 体 | 腕・器具 | 気をつける所 |
|---|---|---|---|---|---|
| クランチ | `crunch` | H2（上の例） | `lieOnFloor` ＋ `spine` | 手は耳の横・`mat` | 腰は床に付けたまま。起き上がりすぎない（肩甲骨が浮くまで） |
| レッグレイズ | `leg-raise` | H2 | `lieOnFloor` | `legs: { thigh: aim(96 → 176, 2), bend: 8 }`・手は体の横・`mat` | 床に寝る形（ぶら下がる形は、ふつう「ハンギングレッグレイズ」と呼び分ける）。腰が床から浮かない。足は、床に付く手前まで |
| アブローラー | `ab-wheel` | H3（上の例） | `kneel` | `hold` 0.24・`abWheel` | 腕は伸ばしたまま。腰が落ちて反らない（`spine` を＋のまま） |

---

## 9. 器具（`gear.ts`・`machines.ts`）

形は「棒」と「箱」だけでできていて、描く側と、当たりを確かめる側が、同じデータを使う。位置（`at`）は、ほとんどが**握る所か、面の真ん中**。

```sh
node tools/forms/sheet.mjs --gear --out=…                         # 全部の器具を、名前つきで並べる
node tools/forms/sheet.mjs --gear=fit フェイスプル --us=0,1 --out=…  # 体が入った仮の姿勢（tools/forms/gear-poses.ts。写して始めてよい）
```

| 種類 | 部品 |
|---|---|
| 持つもの | `barbell(at)`（腰に当てる筒つきは `{ pad: true }`）・`ezBar(at, 回転)`・`dumbbell(at, 棒の向き)`・`smithBar(at)`・`latBar(at)`・`cableBar(at)`・`closeGrip(at, ケーブルの方)`・`handle(at, 棒の向き, ケーブルの方)`・`rope(結び目, { L, R })`・`abWheel(at)` |
| 台 | `bench({ back, height, z })` … `back`（背中の面）・`seat`（お尻の面）。`crossBench({ height, z })` … 横向き。`top`（上の面）・`edge`（体の側の角）。`step(at)` … `top`。`calfBlock()` … `top`・`rail`（手を添える棒の真ん中）。`mat(z)` |
| 立つもの | `pullUpBar(高さ)`・`dipBars(高さ, 間)`・`smithRack(z)`・`cableTower(滑車)` |
| 組み立てる部品 | `latMachine({ seat, thigh, pulley })`・`cable(から, まで)`・`pad`（平たいパッド）・`roller`（丸いパッド）・`lever`（回る腕）・`grip`（握り）・`footPlate`・`rails`・`beam`・`strut`・`stack`・`weight` |
| 置き方 | `put(器具, 場所, 回転)` … 置き場所を変える。`turned(器具, 軸の点, 軸の向き, 度)` … 軸で回す。`joined(名前, …)` … 1つにまとめる。`mirrored(器具)` … 左から右を作る |

**マシン**（`machines.ts`）。`legExtension()` などは `{ at, chair }` を返す。`at(u)` に、体・手足・器具・触れる所が全部入っている。回る軸は、体の関節の位置に合わせてある。

| 部品 | 種目 | `from`（u=0）→ `to`（u=1）の角度と、省いたときの値 |
|---|---|---|
| `legPress({ from, to, width, out, high })` | レッグプレス（45度） | 膝の曲げ 10 → 92。`width` 足の間・`out` つま先の開き・`high` 足を置く高さ（頭の方へ＋） |
| `legExtension({ from, to })` | レッグエクステンション | 膝の曲げ 100 → 8 |
| `legCurl({ from, to })` | レッグカール（座って行う形） | 膝の曲げ 6 → 100 |
| `chestPress({ from, to, width })` | チェストプレス | 肘の曲げ 112 → 12。`width` 始めの握りの間 |
| `pecDeck({ from, to })` | ペックデックフライ | 腕の開き 92 → −9（0 = まっすぐ前、90 = 真横） |
| `lateralRaise({ from, to })` | マシンラテラルレイズ | 腕を上げた角度 14 → 88 |
| `rowSeat({ knee, lean })` | シーテッドロウ | 動きではなく、`gear`（座面・枠・足の板）・`seat`・`body`・`legs`・`pulley`（滑車）を返す |
| `cableStation(滑車, 始めの結び目)` | ケーブルの種目 | 返る関数に、いまの結び目（取っ手とケーブルがつながる所）を渡すと、柱・ケーブル・持ち上がる重りになる |

- `touch` は名前（`gear.name`）で探すので、同じ名前の器具を2つ置かない
- 体が通りぬけてよい柱などには、`ghost` が付いている（当たりを確かめない。体の手前に来たら透ける）。自分で `rod`・`box` を足すときも、奥の柱には付ける
- 商品の名前は、器具の名前にも、文にも書かない
