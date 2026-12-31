# 3Dの体の出典

`body.glb`（今日の画面の体）と `form-body.glb`（種目のフォームで動く体）は、次のデータを加工して作りました。

> BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International

- 配布元: [BodyParts3D（LSDB Archive）](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html)
- ライセンス: [利用許諾のページ](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html)（2025-02-27 更新のもの）・[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)
- 改変と再配布ができる。条件は、上の1行の表示と、改変したことを示すこと

## 変えた所

- 右半身だけを取り出し、左は表示するときに鏡で写す
- 皮ふは外側の面だけにし、細部をなくして、なめらかなマネキンのようにした
- 筋肉は、外から見える面だけを残し、三角形を減らした。アプリの部位ごとに分けた。脊柱起立筋は、広背筋と僧帽筋の下にあって見えないので、もとのデータの筋肉の輪郭から場所だけを決め、その上の面を光らせる（`spine.ts`）
- もとのデータに広背筋がないので、下の筋肉と骨の表面から形を起こした。腹は1枚に張り直した
- 骨と筋肉をまとめて、すき間を埋める下地（芯）を作った
- `form-body.glb` は、曲げられるように、もとのデータでつながっていたわきと股の皮ふを切り開いて張り直し、骨盤の底などのすき間をふさぎ、どの骨と一緒に動くか（重み）を付けた

作り方のスクリプトは [tools/avatar/](../../tools/avatar/) にある。`body.glb`・`form-body.glb` を配るときは、上の1行の表示をアプリの画面と README にも出す。
