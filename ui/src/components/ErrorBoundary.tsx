import { Component, type ErrorInfo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, RefreshCw, Home, Bug } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ErrorBoundaryProps {
  children: ReactNode;
  /** "global" shows full-page fallback; "page" shows inline fallback */
  level?: "global" | "page";
  /** Optional label for identifying which boundary caught the error */
  name?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ errorInfo });
    console.error(`[ErrorBoundary${this.props.name ? `:${this.props.name}` : ""}]`, error, errorInfo);
  }

  handleReload = (): void => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  handleFullReload = (): void => {
    window.location.reload();
  };

  handleGoHome = (): void => {
    window.location.href = "/";
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const level = this.props.level ?? "page";

    if (level === "global") {
      return (
        <GlobalFallback
          error={this.state.error}
          onRetry={this.handleReload}
          onFullReload={this.handleFullReload}
        />
      );
    }

    return (
      <PageFallback
        error={this.state.error}
        onRetry={this.handleReload}
        onGoHome={this.handleGoHome}
      />
    );
  }
}

function GlobalFallback({
  error,
  onRetry,
  onFullReload,
}: {
  error: Error | null;
  onRetry: () => void;
  onFullReload: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="mx-auto max-w-md text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10">
          <AlertTriangle className="h-7 w-7 text-destructive" />
        </div>
        <h1 className="text-xl font-semibold">{t("errorBoundary.globalTitle", "Something went wrong")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("errorBoundary.globalDescription", "An unexpected error occurred. You can try recovering or reload the app.")}
        </p>
        {error && (
          <details className="mt-4 rounded-md border border-border bg-muted/30 p-3 text-left">
            <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
              <Bug className="mr-1 inline h-3 w-3" />
              {t("errorBoundary.details", "Error details")}
            </summary>
            <pre className="mt-2 overflow-x-auto text-xs text-destructive">
              {error.message}
              {error.stack && `\n\n${error.stack}`}
            </pre>
          </details>
        )}
        <div className="mt-6 flex items-center justify-center gap-3">
          <Button variant="outline" onClick={onRetry}>
            <RefreshCw className="mr-2 h-4 w-4" />
            {t("errorBoundary.retry", "Try again")}
          </Button>
          <Button onClick={onFullReload}>
            <RefreshCw className="mr-2 h-4 w-4" />
            {t("errorBoundary.reload", "Reload app")}
          </Button>
        </div>
      </div>
    </div>
  );
}

function PageFallback({
  error,
  onRetry,
  onGoHome,
}: {
  error: Error | null;
  onRetry: () => void;
  onGoHome: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="mx-auto max-w-md text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
          <AlertTriangle className="h-6 w-6 text-destructive" />
        </div>
        <h2 className="text-lg font-semibold">{t("errorBoundary.pageTitle", "This section encountered an error")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("errorBoundary.pageDescription", "The rest of the app is still working. You can try again or go back to the dashboard.")}
        </p>
        {error && (
          <details className="mt-4 rounded-md border border-border bg-muted/30 p-3 text-left">
            <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
              <Bug className="mr-1 inline h-3 w-3" />
              {t("errorBoundary.details", "Error details")}
            </summary>
            <pre className="mt-2 overflow-x-auto text-xs text-destructive">{error.message}</pre>
          </details>
        )}
        <div className="mt-6 flex items-center justify-center gap-3">
          <Button variant="outline" onClick={onRetry}>
            <RefreshCw className="mr-2 h-4 w-4" />
            {t("errorBoundary.retry", "Try again")}
          </Button>
          <Button variant="outline" onClick={onGoHome}>
            <Home className="mr-2 h-4 w-4" />
            {t("errorBoundary.goHome", "Go to dashboard")}
          </Button>
        </div>
      </div>
    </div>
  );
}
