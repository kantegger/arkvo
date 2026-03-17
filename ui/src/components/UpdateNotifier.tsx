import { useEffect, useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Download, RefreshCw, CheckCircle2, AlertCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type UpdateStatusState =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "available"; version: string }
  | { state: "not-available" }
  | { state: "downloading"; percent: number }
  | { state: "downloaded"; version: string }
  | { state: "error"; message: string };

export function UpdateNotifier() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<UpdateStatusState>({ state: "idle" });
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // Get initial status
    window.electronAPI?.getUpdateStatus?.().then((s) => {
      if (s) setStatus(s as UpdateStatusState);
    });
    // Listen for updates
    window.electronAPI?.onUpdateStatus?.((s) => {
      setStatus(s as UpdateStatusState);
      setDismissed(false); // Re-show on new status
    });
  }, []);

  const handleDownload = useCallback(() => {
    window.electronAPI?.downloadUpdate?.();
  }, []);

  const handleInstall = useCallback(() => {
    window.electronAPI?.installUpdate?.();
  }, []);

  // Only show for actionable states
  if (dismissed) return null;
  if (status.state === "idle" || status.state === "checking" || status.state === "not-available") return null;

  return (
    <div className="flex items-center gap-3 border-b border-blue-500/30 bg-blue-500/10 px-4 py-2 text-sm">
      {status.state === "available" && (
        <>
          <Download className="h-4 w-4 shrink-0 text-blue-400" />
          <span className="flex-1 text-blue-200">
            {t("update.available", { version: status.version, defaultValue: `Version ${status.version} is available.` })}
          </span>
          <Button
            size="sm"
            variant="outline"
            className="border-blue-500/40 text-blue-200 hover:bg-blue-500/20"
            onClick={handleDownload}
          >
            {t("update.download", "Download")}
          </Button>
        </>
      )}

      {status.state === "downloading" && (
        <>
          <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-blue-400" />
          <span className="flex-1 text-blue-200">
            {t("update.downloading", { percent: status.percent, defaultValue: `Downloading update... ${status.percent}%` })}
          </span>
          <div className="h-1.5 w-32 overflow-hidden rounded-full bg-blue-900/50">
            <div
              className="h-full rounded-full bg-blue-400 transition-all"
              style={{ width: `${status.percent}%` }}
            />
          </div>
        </>
      )}

      {status.state === "downloaded" && (
        <>
          <CheckCircle2 className="h-4 w-4 shrink-0 text-green-400" />
          <span className="flex-1 text-green-200">
            {t("update.ready", { version: status.version, defaultValue: `Version ${status.version} is ready to install.` })}
          </span>
          <Button
            size="sm"
            variant="outline"
            className="border-green-500/40 text-green-200 hover:bg-green-500/20"
            onClick={handleInstall}
          >
            {t("update.installRestart", "Install & Restart")}
          </Button>
        </>
      )}

      {status.state === "error" && (
        <>
          <AlertCircle className="h-4 w-4 shrink-0 text-yellow-400" />
          <span className="flex-1 text-yellow-200">
            {t("update.error", "Update check failed. You can try again later.")}
          </span>
        </>
      )}

      <button
        onClick={() => setDismissed(true)}
        className="rounded p-1 text-muted-foreground hover:bg-accent/50"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
