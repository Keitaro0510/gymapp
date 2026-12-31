// 画面を描けなかったとき。ほかの画面は動いたまま、その画面だけに案内を出す
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { GhostButton } from './buttons.tsx';

interface Props {
  children: ReactNode;
  /** 案内を入れる枠（重ねて開いた画面では、もどるボタンの付いた SubPage に入れる） */
  frame?(body: ReactNode): ReactNode;
}

export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true }; }
  override componentDidCatch(error: unknown, info: ErrorInfo): void { console.error('画面を描けませんでした', error, info.componentStack); }
  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    const body = (
      <div className="flex min-h-full flex-col justify-center gap-3 px-1 py-10" role="alert">
        <p className="text-19 font-semibold">この画面を開けませんでした</p>
        <p className="mb-3 text-14 text-ice">記録は消えていません。開き直しても同じときは、前の版でも、同じ記録を見たり付けたりできます。</p>
        <GhostButton icon="refresh" onClick={() => this.setState({ failed: false })}>この画面を開き直す</GhostButton>
        <a className="btn btn-ghost" href="./old/">前の版を開く</a>
      </div>
    );
    return this.props.frame ? this.props.frame(body) : body;
  }
}
