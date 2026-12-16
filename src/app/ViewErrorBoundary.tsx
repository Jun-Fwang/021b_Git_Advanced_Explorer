import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** What the message calls the part that failed. */
  label: string;
}

interface State {
  error: Error | null;
}

/**
 * Keeps a failing part of the screen from blanking the whole window (from 802): React removes
 * every component when a render throws and nothing catches it. Files are only changed by
 * finished commands, so nothing on disk is lost; "다시 그리기" draws the part again.
 */
export class ViewErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`${this.props.label} 화면 오류`, error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="view-error" role="alert">
        <p>{this.props.label} 화면을 그리는 중 오류가 났습니다. 파일은 바뀌지 않았습니다.</p>
        <p className="view-error-message">{error.message}</p>
        <button onClick={() => this.setState({ error: null })}>다시 그리기</button>
      </div>
    );
  }
}
