import { useEffect, useState, useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useBreadcrumbs } from "../context/BreadcrumbContext";
import { licenseApi } from "../api/license";
import { Button } from "@/components/ui/button";
import {
  Shield,
  Check,
  AlertTriangle,
  Monitor,
  Download,
  RefreshCw,
  CheckCircle2,
  Laptop,
  X,
  Scale,
} from "lucide-react";
import { Field } from "../components/agent-config-primitives";

// ── Update status type (mirrors electron.d.ts) ─────────────────────
type AppUpdateStatus =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "available"; version: string }
  | { state: "not-available" }
  | { state: "downloading"; percent: number }
  | { state: "downloaded"; version: string }
  | { state: "error"; message: string };

// ── Page ────────────────────────────────────────────────────────────
export function AppSettings() {
  const { t } = useTranslation();
  const { setBreadcrumbs } = useBreadcrumbs();

  useEffect(() => {
    setBreadcrumbs([{ label: t("appSettings.title") }]);
  }, [setBreadcrumbs, t]);

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center gap-2">
        <Monitor className="h-5 w-5 text-muted-foreground" />
        <h1 className="text-lg font-semibold">{t("appSettings.title")}</h1>
      </div>

      {/* Software Update (desktop only) */}
      {window.electronAPI && <AppUpdateSection />}

      {/* License */}
      <LicenseSection />

      {/* Open Source License */}
      <OpenSourceSection />
    </div>
  );
}

// ── Software Update ──────────────────────────────────────────────────
function AppUpdateSection() {
  const { t } = useTranslation();
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [status, setStatus] = useState<AppUpdateStatus>({ state: "idle" });
  const [lastChecked, setLastChecked] = useState<Date | null>(null);

  useEffect(() => {
    window.electronAPI?.getVersion?.().then((v) => setAppVersion(v));
    window.electronAPI?.getUpdateStatus?.().then((s) => {
      if (s) setStatus(s as AppUpdateStatus);
    });
    window.electronAPI?.onUpdateStatus?.((s) => {
      setStatus(s as AppUpdateStatus);
      if (s.state === "not-available" || s.state === "available") {
        setLastChecked(new Date());
      }
    });
  }, []);

  const handleCheck = useCallback(() => {
    window.electronAPI?.checkForUpdate?.();
  }, []);

  const handleDownload = useCallback(() => {
    window.electronAPI?.downloadUpdate?.();
  }, []);

  const handleInstall = useCallback(() => {
    window.electronAPI?.installUpdate?.();
  }, []);

  return (
    <div className="space-y-4">
      <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
        <Download className="h-3.5 w-3.5" />
        {t("settings.appUpdate")}
      </div>
      <div className="space-y-3 rounded-md border border-border px-4 py-4">
        {/* Current version */}
        <div className="flex items-center justify-between">
          <div className="text-sm">
            <span className="text-muted-foreground">{t("settings.currentVersion")}: </span>
            <span className="font-mono font-medium">{appVersion ?? "—"}</span>
          </div>
          {lastChecked && (
            <span className="text-xs text-muted-foreground">
              {t("settings.lastChecked")}: {lastChecked.toLocaleTimeString()}
            </span>
          )}
        </div>

        {status.state === "available" && (
          <div className="flex items-center gap-3 rounded-md border border-blue-500/30 bg-blue-500/10 px-3 py-2">
            <Download className="h-4 w-4 shrink-0 text-blue-500" />
            <span className="flex-1 text-sm">
              {t("update.available", {
                version: status.version,
                defaultValue: `Version ${status.version} is available.`,
              })}
            </span>
            <Button size="sm" onClick={handleDownload}>
              {t("update.download", "Download")}
            </Button>
          </div>
        )}

        {status.state === "downloading" && (
          <div className="flex items-center gap-3 rounded-md border border-blue-500/30 bg-blue-500/10 px-3 py-2">
            <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-blue-500" />
            <span className="flex-1 text-sm">
              {t("update.downloading", {
                percent: status.percent,
                defaultValue: `Downloading... ${status.percent}%`,
              })}
            </span>
            <div className="h-1.5 w-32 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-blue-500 transition-all"
                style={{ width: `${status.percent}%` }}
              />
            </div>
          </div>
        )}

        {status.state === "downloaded" && (
          <div className="flex items-center gap-3 rounded-md border border-green-500/30 bg-green-500/10 px-3 py-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-green-500" />
            <span className="flex-1 text-sm">
              {t("update.ready", {
                version: status.version,
                defaultValue: `Version ${status.version} is ready to install.`,
              })}
            </span>
            <Button size="sm" onClick={handleInstall}>
              {t("update.installRestart", "Install & Restart")}
            </Button>
          </div>
        )}

        {status.state === "error" && (
          <div className="flex items-center gap-3 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
            <span className="flex-1 text-sm text-destructive">{status.message}</span>
          </div>
        )}

        {status.state === "not-available" && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-green-500" />
            {t("settings.upToDate")}
          </div>
        )}

        {status.state !== "downloading" && status.state !== "downloaded" && (
          <div className="pt-2 border-t border-border">
            <Button
              size="sm"
              variant="outline"
              onClick={handleCheck}
              disabled={status.state === "checking"}
            >
              {status.state === "checking" ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  {t("settings.checking")}
                </>
              ) : (
                <>
                  <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                  {t("settings.checkForUpdates")}
                </>
              )}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Open Source License ──────────────────────────────────────────────
function OpenSourceSection() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  const licenseText = `MIT License

Copyright (c) 2025-2026 Arkvo Tech
Copyright (c) 2025 Paperclip AI
Copyright (c) 2025 AgentLand Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

  return (
    <div className="space-y-4">
      <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
        <Scale className="h-3.5 w-3.5" />
        {t("settings.openSourceLicense")}
      </div>
      <div className="space-y-3 rounded-md border border-border px-4 py-4">
        <div className="text-sm text-muted-foreground">
          {t("settings.openSourceDescription")}
        </div>
        <Button size="sm" variant="outline" onClick={() => setOpen(!open)}>
          {open ? t("settings.hideLicense") : t("settings.viewLicense")}
        </Button>
        {open && (
          <pre className="mt-3 max-h-64 overflow-auto rounded-md border border-border bg-muted/50 p-4 text-xs whitespace-pre-wrap font-mono">
            {licenseText}
          </pre>
        )}
      </div>
    </div>
  );
}

// ── License ──────────────────────────────────────────────────────────
function LicenseSection() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [licenseKey, setLicenseKey] = useState("");
  const [activateError, setActivateError] = useState<string | null>(null);

  const licenseQuery = useQuery({
    queryKey: ["license"],
    queryFn: () => licenseApi.getStatus(),
  });

  const activateMutation = useMutation({
    mutationFn: (key: string) => licenseApi.activate(key),
    onSuccess: () => {
      setLicenseKey("");
      setActivateError(null);
      queryClient.invalidateQueries({ queryKey: ["license"] });
    },
    onError: (err) => {
      setActivateError(
        err instanceof Error ? err.message : t("settings.activationFailed"),
      );
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: () => licenseApi.deactivate(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["license"] });
    },
  });

  const releaseDeviceMutation = useMutation({
    mutationFn: (targetMachineId: string) =>
      licenseApi.releaseDevice(targetMachineId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["license"] });
    },
  });

  const status = licenseQuery.data;

  return (
    <div className="space-y-4">
      <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
        <Shield className="h-3.5 w-3.5" />
        {t("settings.license")}
      </div>
      <div className="space-y-3 rounded-md border border-border px-4 py-4">
        {/* Current status */}
        {status && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                  status.expired
                    ? "bg-destructive/10 text-destructive"
                    : status.tier === "trial"
                      ? "bg-muted text-muted-foreground"
                      : "bg-green-500/10 text-green-600"
                }`}
              >
                {status.tierLabel}
              </span>
              {status.expired && (
                <span className="flex items-center gap-1 text-xs text-destructive">
                  <AlertTriangle className="h-3 w-3" />
                  {t("settings.licenseExpired")}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
              <div>
                {t("settings.licenseAgents")}:{" "}
                <span className="font-medium text-foreground">
                  {status.currentAgents}
                </span>{" "}
                / {status.maxAgents}
              </div>
              <div>
                {t("settings.licenseCompanies")}:{" "}
                <span className="font-medium text-foreground">
                  {status.currentCompanies}
                </span>{" "}
                / {status.maxCompanies}
              </div>
              {status.expiresAt && (
                <div>
                  {t("settings.licenseExpires")}:{" "}
                  <span className="font-medium text-foreground">
                    {new Date(status.expiresAt).toLocaleDateString()}
                  </span>
                </div>
              )}
              {status.licenseeName && (
                <div>
                  {t("settings.licenseLicensee")}:{" "}
                  <span className="font-medium text-foreground">
                    {status.licenseeName}
                  </span>
                </div>
              )}
            </div>
            {/* Agent usage bar */}
            <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  status.currentAgents >= status.maxAgents
                    ? "bg-destructive"
                    : status.currentAgents >= status.maxAgents * 0.8
                      ? "bg-yellow-500"
                      : "bg-green-500"
                }`}
                style={{
                  width: `${Math.min(100, (status.currentAgents / status.maxAgents) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Activate key input */}
        <div className="space-y-2 pt-2 border-t border-border">
          <Field
            label={
              status?.tier !== "trial"
                ? t("settings.updateLicenseKey")
                : t("settings.activateLicenseKey")
            }
            hint={t("settings.activateLicenseHint")}
          >
            <div className="flex gap-2">
              <input
                type="text"
                className="flex-1 rounded-md border border-border bg-transparent px-2.5 py-1.5 text-sm font-mono outline-none"
                placeholder="ARKVO-..."
                value={licenseKey}
                onChange={(e) => {
                  setLicenseKey(e.target.value);
                  setActivateError(null);
                }}
              />
              <Button
                size="sm"
                disabled={!licenseKey.trim() || activateMutation.isPending}
                onClick={() => activateMutation.mutate(licenseKey.trim())}
              >
                {activateMutation.isPending
                  ? t("settings.activating")
                  : t("settings.activate")}
              </Button>
            </div>
          </Field>
          {activateError && (
            <p className="text-xs text-destructive">{activateError}</p>
          )}
          {activateMutation.isSuccess && (
            <p className="text-xs text-green-600 flex items-center gap-1">
              <Check className="h-3 w-3" /> {t("settings.licenseActivated")}
            </p>
          )}
        </div>

        {/* Activated devices */}
        {status && status.tier !== "trial" && status.devices.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-border">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1">
                <Laptop className="h-3 w-3" />
                {t("settings.devices")}
              </span>
              <span className="text-xs text-muted-foreground">
                {status.currentDevices} / {status.maxDevices}
              </span>
            </div>
            <div className="space-y-1">
              {status.devices.map((device) => (
                <div
                  key={device.machineId}
                  className="flex items-center justify-between rounded-md border border-border px-3 py-1.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Laptop className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="font-medium">{device.machineName}</span>
                    {device.isCurrent && (
                      <span className="rounded bg-green-500/10 px-1.5 py-0.5 text-[10px] font-medium text-green-600">
                        {t("settings.thisDevice")}
                      </span>
                    )}
                  </div>
                  {!device.isCurrent && (
                    <button
                      className="text-muted-foreground hover:text-destructive transition-colors"
                      title={t("settings.releaseDevice")}
                      disabled={releaseDeviceMutation.isPending}
                      onClick={() => {
                        if (window.confirm(t("settings.releaseDeviceConfirm", { name: device.machineName }))) {
                          releaseDeviceMutation.mutate(device.machineId);
                        }
                      }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Deactivate */}
        {status && status.tier !== "trial" && (
          <div className="pt-2 border-t border-border">
            <Button
              size="sm"
              variant="ghost"
              className="text-xs text-muted-foreground"
              disabled={deactivateMutation.isPending}
              onClick={() => {
                if (window.confirm(t("settings.removeLicenseConfirm"))) {
                  deactivateMutation.mutate();
                }
              }}
            >
              {t("settings.removeLicense")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
