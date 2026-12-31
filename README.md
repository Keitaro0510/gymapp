# gymapp

筋トレの記録アプリ（PWA）。iPhone のホーム画面から使っている。

**公開URL**: https://keitaro0510.github.io/gymapp/

## 今できること

| タブ | 中身 |
|---|---|
| 今日 | 青く透ける3Dの体。鍛えた部位が熱を帯びて光る（負荷／回復の切り替え、今日／今週、部位を押すと詳しく）。コーチのひとこと、部位と時間から組むメニュー、週の目標 |
| 記録 | 重さと回数を±で合わせて、1回押すだけで記録。最初の値は前回の記録か、メニューの目安。セットのあとはレストの水が下がっていく。入力の途中で閉じても、続きから戻る。自己ベストが出ると、その部位が光る。「フォーム」を押すと、その種目のやり方を、3Dの体が動いて見せる（標準の39種目。メニューと種目のページからも開ける） |
| カレンダー | 日ごとの丸に水がたまる月の表、日の詳細、履歴の一覧、月と年のふり返り |
| 分析 | 伸びと停滞の知らせ、最高重量・量・頻度のグラフ、部位ごとのセット数とバランス、ヒートマップ、全期間の統計 |
| 設定（歯車） | 種目の管理（部位・やり方のメモ・解説動画）、目的と目標、レストの長さ、バックアップ JSON の書き出し・読み込み、前の版を開く |

記録は Supabase（maney-app と同じプロジェクト。`gym_` のテーブル）に保存する。maney-app と同じ Google アカウントでログインする（ログインは共有）。通信できないときは端末に残し、つながったら送る。

作り直す前の版は [/gymapp/old/](https://keitaro0510.github.io/gymapp/old/) に残してある（設定からも開ける。データの形は同じなので、どちらで記録しても同じ記録になる）。

## 作り方

Vite + TypeScript（strict）+ React + Tailwind。3Dの体は three.js で、今日の画面かフォームを開いたときに後から読む。

```
npm install           # 部品を入れる（最初の1回）
npm run dev           # 手元で動かす（http://127.0.0.1:8766/）
npm run typecheck     # 型の検査
npm test              # 計算と同期のテスト
npm run test:screens  # 画面のテスト（最初に npx playwright install chromium）
npm run build         # dist/ にビルドする
```

`npm run dev` のあいだは、架空の記録が入った画面を `/demo.html` で、部品の一覧を `/parts.html` で見られる（本物の Supabase には通信しない。公開するファイルには入らない）。

| 場所 | 中身 |
|---|---|
| `src/screens/` | 画面 |
| `src/react/` | 画面の部品と使い方（[README](src/react/README.md)） |
| `src/avatar/` | 3Dの体（[README](src/avatar/README.md)） |
| `src/forms/` | 種目のフォーム: 動き・器具・確かめ方・出典（[手引き](src/forms/README.md)） |
| `src/coach/` | 停滞・次の重さ・回復・メニュー・ふり返りの計算。画面に触れない関数だけを置く |
| `src/sync.ts` ほか | 同期（[docs/DB.md](docs/DB.md)） |
| `old/` | 作り直す前の版（`scripts/build-old.sh` で作る。手で直さない） |

公開は main に入ると GitHub Actions（`.github/workflows/deploy.yml`）が行う。

## 方針

決めたこと・進める順番は [docs/PLAN.md](docs/PLAN.md)。作り直しの設計は [docs/superpowers/specs/2026-12-30-gymapp-v2-design.md](docs/superpowers/specs/2026-12-30-gymapp-v2-design.md)。

姉妹アプリ [maney-app](https://github.com/Keitaro0510/maney-app)（家計・予定・タスク）とは、DB とログインを共有するが、画面はつながない（2026-11-24 に連携をやめた。maney-app の D43）。

## データの出典

3Dの体（`src/avatar/` の `body.glb`・`form-body.glb` と、そこから作った静止画）は、次のデータを加工して作った。変えた所は [src/avatar/CREDITS.md](src/avatar/CREDITS.md)。

> BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International
