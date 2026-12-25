import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Something went wrong. Please reload the app.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('LudoVox ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-light-surface text-light-on-surface flex items-center justify-center p-6">
          <div className="max-w-sm w-full p-6 rounded-xl bg-light-surface-container-lowest border-[1.5px] border-light-outline-variant shadow-[0_3px_0_0_rgba(24,28,31,0.1)] flex flex-col gap-4 text-center">
            <h1 className="font-display text-headline-lg">Oops! Table hiccup</h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              We hit a quick connection error. Tap below to reload LudoVox.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] rounded-full bg-light-primary text-white font-label text-label-lg cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
