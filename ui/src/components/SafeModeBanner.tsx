import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SafeModeBanner() {
  const { t } = useTranslation();
  const [safeMode, setSafeMode] = useState(false);

  useEffect(() => {
    window.electronAPI?.isSafeMode?.().then((v) => setSafeMode(v === true));
  }, []);

  if (!safeMode) return null;

  return (
    <div className="flex items-center gap-3 border-b border-yellow-500/30 bg-yellow-500/10 px-4 py-2 text-sm">
      <ShieldAlert className="h-4 w-4 shrink-0 text-yellow-500" />
      <span className="flex-1 text-yellow-200">
        {t("safeMode.banner", "Safe Mode — Heartbeats are disabled due to repeated crashes. Review your agent configurations before resuming.")}
      </span>
      <Button
        size="sm"
        variant="outline"
        className="border-yellow-500/40 text-yellow-200 hover:bg-yellow-500/20"
        onClick={() => window.electronAPI?.exitSafeMode?.()}
      >
        {t("safeMode.exit", "Exit Safe Mode & Restart")}
      </Button>
    </div>
  );
}
