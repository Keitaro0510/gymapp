# 3Dの体（src/avatar/body.glb）の作り方

アプリの3Dの体は、公開されている人体のデータから、ここにあるスクリプトで作る。アプリの動作やビルドには要らない（作り直すときだけ使う）。

## もとのデータ

- BodyParts3D 4.0（IS-A Tree）: <https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/> の `isa_BP3D_4.0_obj_99.zip`
- ライセンス: [CC BY 4.0](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html)。必ず出す表示は [src/avatar/CREDITS.md](../../src/avatar/CREDITS.md)
- 大きいので、このリポジトリには入れない

## 必要なもの

- Python 3.12 と `numpy scipy trimesh pymeshlab scikit-image networkx shapely rtree embreex matplotlib`
- Node と `@gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer`（アプリの依存には足さない。別のフォルダに入れる）

## 手順

`T` はこのフォルダ、`W` は空の作業フォルダ（どちらも絶対パスで渡す）。もとのデータを読む Python は `-I` を付けて動かす。

```sh
python -I "$T/extract.py" isa_BP3D_4.0_obj_99.zip "$W/obj"           # OBJ だけを取り出す
python -I "$T/build.py" "$T" "$W/obj" "$T/bones.txt" "$W/mesh"        # 右半身の筋肉・芯・皮ふ（1分くらい）
node "$T/pack.mjs" "$W/mesh" "$W/body.glb"                            # 量子化と圧縮
cp "$W/body.glb" src/avatar/body.glb
```

| ファイル | すること |
|---|---|
| `parts.py` | もとの部品（FJ番号）と、アプリの14の部位・筋の流れの対応 |
| `bones.txt` | 骨の部品の一覧 |
| `build.py` | 本体。詰め物（芯）づくり、広背筋の形、腹の張り直し、見える面だけを残す、三角形を減らす、筋の流れ・くぼみの暗さ |
| `pack.mjs` | 1つの GLB にまとめて圧縮する |
| `preview.html` | アプリの画面なしで体だけを確かめるページ。`npx vite` で `/tools/avatar/preview.html` を開く（公開するファイルには入らない） |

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
- `_WGT`: 部位1の重み・部位2の重み・肉づき・くぼみの暗さ
- `_FIB`: 筋の横方向の位置・縦方向の位置（筋肉だけ）
