/**
 * @file Reusable React Error Boundary catching unexpected rendering errors with auth-styled error notification.
 */

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, Home } from 'lucide-react';

export interface ErrorBoundaryProps {
  /** Child component subtree to protect. */
  children: ReactNode;
  /** Optional custom static fallback element. */
  fallback?: ReactNode;
  /** Optional custom render function providing error and reset handler. */
  fallbackRender?: (props: { error: Error; resetErrorBoundary: () => void }) => ReactNode;
  /** Optional callback invoked when the boundary resets. */
  onReset?: () => void;
  /** Optional callback invoked when an error is caught. */
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  /** Optional override for home destination link. */
  homePath?: string;
  /** Optional override for home link label. */
  homeLabel?: string;
  /** Optional custom title for the fallback screen. */
  title?: string;
  /** Optional custom description for the fallback screen. */
  description?: string;
}

export interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * @description Catches runtime render errors, displays a branded TallyBakery fallback adopting the auth error styling, and prevents white-screen crashes.
 * @example
 * ```tsx
 * <ErrorBoundary homePath="/admin/dashboard" homeLabel="Back to Dashboard">
 *   <DashboardView />
 * </ErrorBoundary>
 * ```
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
    };
  }

  /**
   * Updates state so the next render will show the fallback UI.
   * @param {Error} error - The caught runtime error.
   * @returns {ErrorBoundaryState} State with hasError true and captured error.
   */
  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      error,
    };
  }

  /**
   * Lifecycle hook to log error details and notify listeners.
   * @param {Error} error - The caught error.
   * @param {ErrorInfo} errorInfo - Component stack trace information.
   */
  override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    if (process.env.NODE_ENV !== 'production') {
      console.error('[ErrorBoundary caught an error]:', error, errorInfo);
    }

    if (this.props.onError) {
      this.props.onError(error, errorInfo);
    }
  }

  /**
   * Resets the boundary state and invokes the onReset callback.
   */
  resetErrorBoundary = (): void => {
    if (this.props.onReset) {
      this.props.onReset();
    }
    this.setState({
      hasError: false,
      error: null,
    });
  };

  /**
   * User action handler for 'Try Again' button, resetting state and reloading the window if in browser.
   */
  handleTryAgain = (): void => {
    this.resetErrorBoundary();
    if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
      window.location.reload();
    }
  };

  override render(): ReactNode {
    const { hasError, error } = this.state;
    const {
      children,
      fallback,
      fallbackRender,
      homePath = '/',
      homeLabel = 'Go to Home',
      title = 'Something went wrong',
      description = 'An unexpected error occurred while rendering this page. Our team has been notified, and you can try again or return home.',
    } = this.props;

    if (!hasError) {
      return children;
    }

    // 1. Render-prop fallback takes precedence
    if (fallbackRender && error) {
      return fallbackRender({
        error,
        resetErrorBoundary: this.resetErrorBoundary,
      });
    }

    // 2. Static custom fallback
    if (fallback) {
      return fallback;
    }

    // 3. Branded TallyBakery fallback interface with open illustration layout
    return (
      <div
        role="alert"
        aria-live="assertive"
        className="flex min-h-screen w-full flex-col items-center justify-center bg-white px-4 py-6 text-center font-sans text-oven-black antialiased sm:px-6"
      >
        <div className="animate-fade-in flex w-full max-w-2xl flex-col items-center text-center">
          {/* System error artwork sized to fit viewport without scrolling */}
          <div className="mb-4 flex w-full max-w-md justify-center">
            <img
              src="/images/Computer_repair_404_flat_composition.jpg"
              alt="System Error Illustration"
              className="max-h-56 w-full object-contain mix-blend-multiply select-none sm:max-h-72"
              loading="eager"
            />
          </div>

          {/* Heading */}
          <h2 className="mb-2 text-2xl font-extrabold tracking-tight text-oven-black sm:text-3xl">
            {title}
          </h2>

          {/* Descriptive helper text */}
          <p className="mb-6 max-w-md text-xs leading-relaxed text-oven-black/75 sm:text-sm">
            {description}
          </p>

          {/* Action buttons */}
          <div className="flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
            <button
              type="button"
              onClick={this.handleTryAgain}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-verdigris px-5 py-2.5 text-sm font-semibold text-flour shadow-xs transition-colors hover:bg-verdigris-lift focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris sm:w-auto"
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              <span>Try Again</span>
            </button>

            <a
              href={homePath}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-rule bg-flour px-5 py-2.5 text-sm font-semibold text-oven-black transition-colors hover:bg-flour/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris sm:w-auto"
            >
              <Home className="size-4" aria-hidden="true" />
              <span>{homeLabel}</span>
            </a>
          </div>
        </div>
      </div>
    );
  }
}
