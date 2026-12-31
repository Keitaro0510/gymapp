# 3Dの体（src/avatar/body.glb・form-body.glb）の作り方

アプリの3Dの体は、公開されている人体のデータから、ここにあるスクリプトで作る。アプリの動作やビルドには要らない（作り直すときだけ使う）。

## もとのデータ

- BodyParts3D 4.0（IS-A Tree）: <https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/> の `isa_BP3D_4.0_obj_99.zip`
- ライセンス: [CC BY 4.0](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html)。必ず出す表示は [src/avatar/CREDITS.md](../../src/avatar/CREDITS.md)
- 大きいので、このリポジトリには入れない

## 必要なもの

- Python 3.12 と `numpy scipy trimesh pymeshlab scikit-image networkx shapely rtree embreex matplotlib`（フォーム用の体には `vtk` も）
- Node と `@gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer`（アプリの依存には足さない。別のフォルダに入れて、`pack.mjs` をそこへ写して動かす。Node は、スクリプトのある所から部品を探すため）

## 手順

`T` はこのフォルダ、`W` は空の作業フォルダ、`N` は Node の部品を入れたフォルダ（どれも絶対パスで渡す）。もとのデータを読む Python は `-I` を付けて動かす。

```sh
python -I "$T/extract.py" isa_BP3D_4.0_obj_99.zip "$W/obj"           # OBJ だけを取り出す
python -I "$T/build.py" "$T" "$W/obj" "$T/bones.txt" "$W/mesh"        # 右半身の筋肉・芯・皮ふ（2分くらい）
cp "$T/pack.mjs" "$N/" && node "$N/pack.mjs" "$W/mesh" "$W/body.glb"  # 量子化と圧縮
cp "$W/body.glb" src/avatar/body.glb
```

| ファイル | すること |
|---|---|
| `parts.py` | もとの部品（FJ番号）と、アプリの14の部位・筋の流れの対応 |
| `bones.txt` | 骨の部品の一覧 |
| `build.py` | 本体。詰め物（芯）づくり、広背筋の形、腹の張り直し、見える面だけを残す、三角形を減らす、筋の流れ・くぼみの暗さ |
| `pack.mjs` | 1つの GLB にまとめて圧縮する |
| `preview.html` | アプリの画面なしで体だけを確かめるページ。`npx vite` で `/tools/avatar/preview.html` を開く（公開するファイルには入らない） |

## フォーム用の体（src/avatar/form-body.glb）

種目のフォームの画面では、同じ体を、骨で曲げて動かす。`body.glb` とは別のデータで、腕と胴の間・左右の太ももの間が開いている（もとの皮ふは、どちらも付け根よりずっと下までくっついていて、曲げると膜やひだになる）。

上の手順の `build.py` までを済ませてから（`$W` に `vox.npz` と `skin.npz` が残る）、続ける。

```sh
node "$T/poses.mjs" "$W/poses.json"                                          # 1. 代表の姿勢と、関節の位置の表
python -I "$T/carve.py" "$T" "$W/obj" "$W"                                   # 2. わきと股を開き、腕と肩の後ろを筋肉に寄せ、顔・手・足先をならした皮ふ（2〜3分。1 の表の、指の関節を使う）
python -I "$T/weights.py" "$T" "$W/obj" "$W"                                 # 3. 体のどこが、どの骨に付くか（数秒）
python -I "$T/soft.py" "$T" "$W/obj" "$W"                                    # 4. 肩と肘のお手本と、それに合わせた重み（5〜8分）
python -I "$T/build.py" "$T" "$W/obj" "$T/bones.txt" "$W/form-mesh" "$W"     # 5. 筋肉・芯・皮ふを作り直し、重みを付ける（2分くらい）
node "$N/pack.mjs" "$W/form-mesh" "$W/form-body.glb" --rig                   # 6. 量子化と圧縮
cp "$W/form-body.glb" src/avatar/form-body.glb
python -I tools/forms/balls.py "$W/form-mesh" "$W/form.npz" "$W/poses.json" > "$W/balls.ts" && mv "$W/balls.ts" src/forms/balls.ts   # 7. 当たりの確かめとカメラが使う、体の太さ
```

| ファイル | すること |
|---|---|
| `poses.ts` | 体の曲がりを確かめる代表の姿勢。足すときはここ |
| `poses.mjs` | 代表の姿勢と、腕をいろいろな向きへ動かした姿勢を、関節ごとの回転と移動の表にする（計算は、アプリと同じ `src/forms/rig.ts` と `src/avatar/skin.ts`） |
| `carve.py` | 皮ふに切れ目を入れる。わきは、腕の側の筋肉と胴の側の筋肉のちょうど真ん中、股は正中。ふちの段は、なめらかにならす。もとの皮ふが筋肉から離れすぎている所（二の腕の後ろ・肘・肩の後ろ）は、筋肉へ寄せる。顔は、服屋のマネキンのように、額・眉の高さ・鼻すじ・あごだけを残す（目鼻や口の細かい形は、ガラスの映りこみが割れて、傷に見える）。手は、指の間を付け根まで開き、こぶしと、その間の谷を付ける。足の指は、1本ずつに分けずにまとめる |
| `weights.py` | 頂点の重み（1つの頂点に関節4つまで）。胴・肩甲骨・腕・脚の境は、体の中を骨から熱が広がるように解いて決める。関節のまわりは、骨の軸に沿って分ける |
| `soft.py` | 肩と肘のまわりの、お手本を作る。体の中を「弾むが、体積は保つ」素材とみなして、姿勢ごとの形を解く。肩は、それにいちばん近くなる重みも解く。最後に `elbow` を付けると、肘だけをやり直す（10秒くらい） |
| `build.py`（作業フォルダも渡す） | 「皮ふの外まで、ほかの筋肉にさえぎられずに出られる面」を残す（姿勢が変わっても穴があかない）。くぼみの暗さは、代表の姿勢の平均。筋肉におおわれている芯に、印を付ける。もとのデータでは空洞の、骨盤の底・下腹の中・肘は、丸い詰め物でふさぐ（すき間ごしに、向こう側が透けないように）。わきの後ろの奥だけは、暗さをそろえる（腕を上げると、すき間の底に、白いかけらが見えるため）。大円筋は、広背筋の下へ深くもぐらせて、かくれた所の光と明るさを広背筋に合わせる（腕を上げると、境から少し顔を出すため）。手首から先は、腱を指の付け根まで続け、手の中の筋肉（`parts.py` の `HAND`。光らせない）を足す。首の上の端・手の中・手首では、筋肉を芯に溶けこませる（切り口が、段や角に見えないように） |

- 頂点の値の `_REG` の4つ目は、筋肉では芯に溶けこむ度合い、皮ふでは映りこみを弱める度合い（顔）。立ち姿の体（`body.glb`）では、どちらも 0
- **関節の位置・補助の関節（`src/avatar/skin.ts`）を変えたら**、1 と、3 から 7 まで（2 は、切れ目・皮ふの厚み・顔・手・足先か、指の関節の位置を変えたときだけ）。指の曲げ方と、親指の形（`FINGERS` の `bend`・`shut`、`THUMB` の `loose`・`fist`・`flat`）だけなら、作り直さなくてよい。`poses.ts` に姿勢を足しただけなら、1 と、4 から（肩を大きく動かす姿勢でなければ、5 から）でよい
- **`skin.ts` の、補正の形の効き具合（`raised`・`FOLD`）を変えたら**、1 と、`weights.py` の付け直しから
- **重みの式（`weights.py`）だけを変えたら**、`python -I "$T/weights.py" "$T" "$W/obj" "$W" "$W/form-mesh"` で重みだけを付け直して、6 と 7 へ

### 腕と肩の曲げ方

- **上腕のひねり**: 上腕の回転を、骨の向きを変える分と、骨の軸まわりのひねりに分ける。ひねりは、補助の関節 `at0`〜`at3` で、肩の先の 0 から、肘の手前の全部まで、少しずつ配る（三角筋は鎖骨と肩甲骨から出ているので、腕をひねっても付け根は回らない）
- **補正の形**: 骨4つの重みを混ぜるだけでは、真上に上げた肩や、深く曲げた肘の形は作れない（ひだ・ちぎれた縁・皮ふのふくらみが残る）。そこで、お手本とのずれと、お手本の法線を、頂点ごとに1つずつ持っておき、腕の上がり（肩）・肘の曲がりに応じて足す。効き具合は `skin.ts` の `fillBones` が決めて、関節の表の「移動」の4つ目に入れる（肩は鎖骨、肘は前腕の関節）。足す前に、お手本を2か所だけ手直しする: 肩甲骨の下のかどが、あばらの幅より外へ出る分をおさえる（広背筋の上のかどが、角のように張り出すため）、背中の皮ふの折れ目をならす（`weights.py` の `write`）
- 関節の表は、浮動小数点のテクスチャで渡す（uniform の配列だと、頂点シェーダーに渡せる数が、少ない端末では足りない）

### 確かめ方

```sh
node tools/avatar/bend.mjs 出力.png                                              # 全部の姿勢 × 3つの向きを1枚に
node tools/avatar/bend.mjs 出力.png '{"poses":["squat"],"yaws":[0,90,180]}'       # 姿勢と向きを選ぶ
node tools/avatar/bend.mjs 出力.png '{"shots":[{"pose":"side","yaw":30,"distance":1.2,"target":[0.15,1.35,0]}],"width":600,"height":600,"columns":1}'   # 寄る
```

- `distance`（m）は小さいほど寄る。`"rod":[高さ, 前後]` で、太さ 28mm の棒を渡して、握りを見る
- `npx vite` で `/tools/avatar/bend.html?pose=squat` を開くと、指で回して見られる
- 直す前と後は、同じ指定の画像を並べて比べる。体の高さが 400〜500px（アプリの大きさ）で気にならなければよい
- 数の決まり（大きさ・関節の番号・左右の対称・裏返らないこと）は `tests/avatar-skin.test.mjs`

## 静止画の体（src/avatar/still/）

3D が来るまで・3D が使えないとき・自己ベストの演出などで使う絵。`body.glb` か、見た目（`src/avatar/body.ts`・`stage.ts`）を変えたら作り直す。Chrome（なければ Playwright の Chromium）が要る。

```sh
node tools/avatar/still.mjs
```

- 前と後ろの土台と、部位ごとの光の層（`warm` 赤み・`hot` その上の明るい光・`cool` 回復の水色）を、アプリと同じカメラ（`avatar.ts` の `aim`）で描いて、「灯す前」との差だけを透明の WebP にする。合計が 500KB を超えたら失敗にする
- 層の位置・引き出し線の先・部位の輪郭・濃さと opacity の対応は、`src/avatar/still/data.ts` に書き出す（手で直さない）

| ファイル | すること |
|---|---|
| `still.mjs`・`still.html`・`still.ts` | 静止画を書き出す |
| `view.html`・`view.tsx` | `AvatarView` と `AvatarStill` を、アプリの画面なしで確かめるページ（`?still` で静止画だけ） |
| `view-test.mjs` | `AvatarView` の動き（用意できた・失われた・裏に回った・使えない・作って捨てる）を確かめる。`node tools/avatar/view-test.mjs`。Safari と同じ仕組みでも見る: `npx playwright install webkit` のあと `AVATAR_BROWSER=webkit node tools/avatar/view-test.mjs` |
| `browser.mjs` | Vite と、画面なしのブラウザを開く |

## 形のデータの中身

- `muscles`・`core`・`skin` の3つのメッシュ。どれも右半身だけ（左は表示するときに鏡で写す）
- 単位は m。本人の左が +x、上が +y、前が +z
- `_REG`: 部位1の番号・部位2の番号・筋肉の番号。番号は `src/muscles.ts` の `MUSCLES` の並び（0から13）
- `_WGT`: 部位1の重み・部位2の重み・肉づき・くぼみの暗さ（`form-body.glb` の皮ふでは、縁の光の強さ。股と、わきの前の端だけ 0。わきの切れ目のふちは弱い）
- `_FIB`: 筋の横方向の位置・縦方向の位置（筋肉だけ）
- `form-body.glb` だけにあるもの（使うのは `src/avatar/skin.ts` の `bend`）:
  - `_JNT`: 付いている関節4つの番号。並びは `skin.ts` の `BONES`（真ん中・右・左の順。データは右半身だけなので、左の番号は出てこない）
  - `_BON`: その重み4つ（合計1）
  - `_GRT`・`_GRB`: 面に沿った2つの向きの、重みの変わり方。曲げたあとの面の向き（法線）を、正しく計算するため。値は平方根で入っていて、`2乗 × GRAD`（1m あたり）に戻す
  - `_FIX`: 補正の形。お手本とのずれ（`× FIX` m）と、効き具合を持つ関節の番号（0 は、補正なし）
  - `_FXN`: お手本の法線の、休めの法線からの差（÷4）と、`どこまでお手本に寄せるか（0〜7）× 4 ＋ お手本での面のつぶれぐあい（0〜3）`
  - `core` の `_REG` の3つ目: 筋肉におおわれている度合い（0〜255）。おおわれている芯は、奥行きだけ奥に描く（大きく曲げた所で、筋肉の上に突き出ないように）
