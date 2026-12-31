// Vite が読むファイルと、Vite の値の型

interface ImportMetaEnv {
  /** npm run dev のときだけ true */
  readonly DEV: boolean;
  /** ビルドしたとき（公開・画面のテスト）だけ true */
  readonly PROD: boolean;
}
interface ImportMeta {
  /** Node のテストの中では undefined（Vite だけが入れる） */
  readonly env: ImportMetaEnv;
}

declare module '*.css';
/** 3D の体。中身は公開するファイルの場所（URL） */
declare module '*.glb' {
  const url: string;
  export default url;
}
declare module '*.webp' {
  const url: string;
  export default url;
}

interface Window {
  /** 起動できた印。index.html の備え（前の版を開く・読み込み直す）が見る。src/app.tsx が付ける */
  __started?: boolean;
}
