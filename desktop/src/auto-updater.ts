import { autoUpdater, type UpdateInfo } from "electron-updater";
import { BrowserWindow, ipcMain } from "electron";

export type UpdateStatus =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "available"; version: string; releaseDate?: string }
  | { state: "not-available" }
  | { state: "downloading"; percent: number }
  | { state: "downloaded"; version: string }
  | { state: "error"; message: string };

let currentStatus: UpdateStatus = { state: "idle" };
let mainWindowRef: BrowserWindow | null = null;

function broadcastStatus(status: UpdateStatus): void {
  currentStatus = status;
  if (mainWindowRef && !mainWindowRef.isDestroyed()) {
    mainWindowRef.webContents.send("update-status", status);
  }
}

export function initAutoUpdater(mainWindow: BrowserWindow): void {
  mainWindowRef = mainWindow;

  // Don't auto-download — let user confirm
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("checking-for-update", () => {
    broadcastStatus({ state: "checking" });
  });

  autoUpdater.on("update-available", (info: UpdateInfo) => {
    broadcastStatus({
      state: "available",
      version: info.version,
      releaseDate: info.releaseDate,
    });
  });

  autoUpdater.on("update-not-available", () => {
    broadcastStatus({ state: "not-available" });
  });

  autoUpdater.on("download-progress", (progress) => {
    broadcastStatus({
      state: "downloading",
      percent: Math.round(progress.percent),
    });
  });

  autoUpdater.on("update-downloaded", (info: UpdateInfo) => {
    broadcastStatus({ state: "downloaded", version: info.version });
  });

  autoUpdater.on("error", (err) => {
    broadcastStatus({ state: "error", message: err.message });
  });

  // IPC handlers
  ipcMain.handle("update:check", async () => {
    try {
      await autoUpdater.checkForUpdates();
    } catch (err) {
      broadcastStatus({
        state: "error",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  ipcMain.handle("update:download", async () => {
    try {
      await autoUpdater.downloadUpdate();
    } catch (err) {
      broadcastStatus({
        state: "error",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  ipcMain.handle("update:install", () => {
    autoUpdater.quitAndInstall(false, true);
  });

  ipcMain.handle("update:getStatus", () => currentStatus);

  // Check for updates after a short delay (don't slow startup)
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => {});
  }, 10_000);
}
