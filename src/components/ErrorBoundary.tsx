import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  compact?: boolean;
  fallbackTitle?: string;
  onRetry?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected display error.',
    };
  }

  public componentDidCatch(error: Error): void {
    if (import.meta.env.DEV) {
      console.error('VoiceCare ErrorBoundary caught:', error);
    }
  }

  private handleRetryView = () => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onRetry?.();
  };

  private handleReload = () => {
    try {
      window.location.reload();
    } catch {
      this.setState({ hasError: false, errorMessage: '' });
    }
  };

  private handleClearCacheAndReload = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // Ignore cleanup errors
    }
    this.handleReload();
  };

  public render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.compact) {
      return (
        <section
          role="alert"
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
        >
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            {this.props.fallbackTitle || 'This section could not load right now'}
          </h2>
          <p className="text-base text-slate-600 dark:text-slate-300">
            Your saved medicines and the rest of VoiceCare remain intact. Check your connection and
            try again.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={this.handleRetryView}
              className="min-h-[48px] px-5 rounded-xl bg-[#0D9488] text-white font-semibold hover:bg-teal-700"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="min-h-[48px] px-5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Reload App
            </button>
          </div>
        </section>
      );
    }

    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-lg">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            {this.props.fallbackTitle || 'VoiceCare could not load cleanly'}
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300">
            Your saved medication records remain stored safely on this device. Tap Retry or Reload
            below to continue.
          </p>
          {this.state.errorMessage && (
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 break-words bg-slate-50 dark:bg-slate-800 p-3 rounded-xl">
              {this.state.errorMessage}
            </p>
          )}
          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              onClick={this.handleRetryView}
              className="flex-1 min-h-[52px] px-4 rounded-xl bg-[#0D9488] text-white font-semibold hover:bg-teal-700"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => void this.handleClearCacheAndReload()}
              className="min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Refresh App Cache
            </button>
          </div>
        </div>
      </div>
    );
  }
}
