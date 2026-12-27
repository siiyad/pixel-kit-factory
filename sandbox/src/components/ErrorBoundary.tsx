import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  label: string;
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = { error: null };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[Sandbox:${this.props.label}]`, error.message, info.componentStack);
  }

  public override render(): ReactNode {
    if (this.state.error) {
      return (
        <div
          role="alert"
          style={{
            borderColor: 'var(--pk-danger)',
            backgroundColor: 'var(--pk-surface)',
            color: 'var(--pk-ink)',
            borderRadius: 'var(--pk-radius-md)',
          }}
          className="m-6 border p-6"
        >
          <h2 className="font-display text-lg font-semibold">
            Render failure in {this.props.label}
          </h2>
          <pre
            className="font-mono-code mt-3 overflow-x-auto whitespace-pre-wrap text-xs"
            style={{ color: 'var(--pk-danger)' }}
          >
            {this.state.error.message}
          </pre>
        </div>
      );
    }

    return this.props.children;
  }
}
