import { app, BrowserWindow, shell, dialog, Menu, ipcMain } from "electron";
import { join } from "node:path";
import { existsSync, readFileSync, writeFileSync, mkdirSync, appendFileSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { hostname, cpus, networkInterfaces } from "node:os";
import { register } from "node:module";
import { ensureNodeRuntime, setupPath, type NodeInstallProgress } from "./node-manager.js";
import { toolManager, getToolBinDir } from "./tool-manager.js";
import { getUserDataPath, getServerPort } from "./paths.js";
import { initAutoUpdater } from "./auto-updater.js";

// Register an ESM loader hook that redirects @embedded-postgres module
// resolution from app.asar → app.asar.unpacked. This ensures the module's
// import.meta.url points to the real filesystem path, so it resolves
// postgres.exe correctly. (Electron only patches execFile for asar, not spawn.)
if (app.isPackaged) {
  register(`data:text/javascript,${encodeURIComponent(`
    export async function resolve(specifier, context, next) {
      const result = await next(specifier, context);
      if (result.url
          && result.url.includes('app.asar')
          && !result.url.includes('app.asar.unpacked')
          && result.url.includes('@embedded-postgres/')) {
        result.url = result.url.replace('app.asar', 'app.asar.unpacked');
      }
      return result;
    }
  `)}`);
}

// Override Electron's default userData path (which includes "@" from the scoped
// package name) to a clean path that PostgreSQL initdb and other tools can handle.
app.setPath("userData", getUserDataPath());

let mainWindow: BrowserWindow | null = null;
let serverInstance: Awaited<ReturnType<typeof import("@arkvo/server")["startServer"]>> | null = null;

const isDev = !app.isPackaged;

// ---------------------------------------------------------------------------
// Crash tracking & safe mode
// ---------------------------------------------------------------------------

const CRASH_WINDOW_MS = 60_000; // 1 minute window
const CRASH_THRESHOLD = 3; // 3 crashes within the window → safe mode

interface CrashRecord {
  timestamps: number[];
  safeMode: boolean;
}

function getCrashFilePath(): string {
  return join(getUserDataPath(), "crash-state.json");
}

function readCrashState(): CrashRecord {
  try {
    const raw = readFileSync(getCrashFilePath(), "utf-8");
    return JSON.parse(raw) as CrashRecord;
  } catch {
    return { timestamps: [], safeMode: false };
  }
}

function writeCrashState(state: CrashRecord): void {
  try {
    writeFileSync(getCrashFilePath(), JSON.stringify(state), "utf-8");
  } catch {
    // Best-effort — if we can't write, we can't track
  }
}

function recordCrash(): boolean {
  const state = readCrashState();
  const now = Date.now();
  state.timestamps.push(now);
  // Keep only recent crashes within the window
  state.timestamps = state.timestamps.filter((t) => now - t < CRASH_WINDOW_MS);
  if (state.timestamps.length >= CRASH_THRESHOLD) {
    state.safeMode = true;
  }
  writeCrashState(state);
  return state.safeMode;
}

function markCleanStartup(): void {
  writeCrashState({ timestamps: [], safeMode: false });
}

function isSafeModeActive(): boolean {
  return readCrashState().safeMode;
}

function clearSafeMode(): void {
  writeCrashState({ timestamps: [], safeMode: false });
}

function appendCrashLog(label: string, error: unknown): void {
  try {
    const logPath = join(getUserDataPath(), "crash.log");
    const timestamp = new Date().toISOString();
    const message = error instanceof Error ? `${error.message}\n${error.stack}` : String(error);
    appendFileSync(logPath, `[${timestamp}] ${label}: ${message}\n\n`, "utf-8");
  } catch {
    // Best-effort
  }
}

// ---------------------------------------------------------------------------
// Process-level crash handlers (installed early, before app.whenReady)
// ---------------------------------------------------------------------------

process.on("uncaughtException", (error) => {
  appendCrashLog("uncaughtException", error);
  const enteredSafeMode = recordCrash();
  console.error("Uncaught exception:", error);

  if (mainWindow && !mainWindow.isDestroyed()) {
    // App is running — show error dialog, don't kill
    dialog.showMessageBoxSync(mainWindow, {
      type: "error",
      title: "Arkvo — Unexpected Error",
      message: `An unexpected error occurred.\n\n${error.message}`,
      detail: enteredSafeMode
        ? "Arkvo will restart in safe mode with heartbeats disabled."
        : "The app will try to continue. If problems persist, restart Arkvo.",
      buttons: enteredSafeMode ? ["Restart in Safe Mode"] : ["OK"],
    });
    if (enteredSafeMode) {
      app.relaunch();
      app.exit(1);
    }
  } else {
    // Still starting up — fatal
    dialog.showErrorBox(
      "Arkvo — Startup Error",
      `${error.message}\n\nPlease check logs at:\n${getUserDataPath()}`,
    );
    app.exit(1);
  }
});

process.on("unhandledRejection", (reason) => {
  // async-exit-hook (used by embedded-postgres) may call graceful shutdown
  // without a callback on certain Electron exit paths. Suppress that noise.
  const reasonText = reason instanceof Error ? reason.message : String(reason);
  if (reasonText.includes("done is not a function")) {
    console.warn("Suppressed benign async-exit-hook error during shutdown");
    return;
  }
  const error = reason instanceof Error ? reason : new Error(String(reason));
  appendCrashLog("unhandledRejection", error);
  recordCrash();
  console.error("Unhandled rejection:", reason);
});

// ---------------------------------------------------------------------------
// Window & UI helpers
// ---------------------------------------------------------------------------

function getUiDistPath(): string {
  if (isDev) {
    return join(import.meta.dirname, "../../ui/dist");
  }
  return join(process.resourcesPath, "ui-dist");
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: "Arkvo",
    icon: join(import.meta.dirname, "../resources/icon.png"),
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Keep "Arkvo" as the window title regardless of page <title>
  win.on("page-title-updated", (e) => e.preventDefault());
  win.once("ready-to-show", () => win.show());

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http")) void shell.openExternal(url);
    return { action: "deny" };
  });

  // Monitor renderer crashes
  win.webContents.on("render-process-gone", (_event, details) => {
    appendCrashLog("render-process-gone", new Error(`Renderer crashed: ${details.reason}`));
    const enteredSafeMode = recordCrash();
    dialog.showMessageBox(win, {
      type: "error",
      title: "Arkvo — Renderer Crashed",
      message: "The display process crashed unexpectedly.",
      detail: enteredSafeMode
        ? "Arkvo will restart in safe mode."
        : "Reloading the page...",
      buttons: enteredSafeMode ? ["Restart in Safe Mode"] : ["Reload"],
    }).then(() => {
      if (enteredSafeMode) {
        app.relaunch();
        app.exit(1);
      } else if (serverInstance) {
        win.loadURL(`http://127.0.0.1:${serverInstance.listenPort}`);
      }
    });
  });

  return win;
}

/**
 * Create the setup/splash window that shows progress during first-launch setup.
 */
function createSetupWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 520,
    height: 400,
    resizable: false,
    title: "Arkvo",
    frame: false,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.once("ready-to-show", () => win.show());

  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: #0a0a0b; color: #e4e4e7;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  height: 100vh; padding: 40px;
  -webkit-app-region: drag; user-select: none;
}
.logo { font-size: 36px; font-weight: 700; margin-bottom: 8px; color: #fff; }
.subtitle { font-size: 14px; color: #71717a; margin-bottom: 40px; }
.status { font-size: 15px; margin-bottom: 16px; text-align: center; min-height: 22px; }
.progress-bar { width: 100%; max-width: 360px; height: 4px; background: #27272a; border-radius: 2px; overflow: hidden; }
.progress-fill { height: 100%; background: #3b82f6; border-radius: 2px; transition: width 0.3s ease; width: 0%; }
.detail { font-size: 12px; color: #52525b; margin-top: 12px; min-height: 18px; }
</style></head><body>
<div class="logo">Arkvo</div>
<div class="subtitle">Preparing your AI workspace...</div>
<div class="status" id="s">Initializing...</div>
<div class="progress-bar"><div class="progress-fill" id="p"></div></div>
<div class="detail" id="d"></div>
</body></html>`;

  win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  return win;
}

/**
 * Send a progress update to the setup window.
 */
function sendProgress(win: BrowserWindow, status: string, percent: number, detail?: string): void {
  if (win.isDestroyed()) return;
  win.webContents.executeJavaScript(
    `document.getElementById('s').textContent=${JSON.stringify(status)};` +
    `document.getElementById('p').style.width='${percent}%';` +
    `document.getElementById('d').textContent=${JSON.stringify(detail ?? "")};`
  ).catch(() => {});
}

async function bootServer(safeMode: boolean): Promise<void> {
  const dataDir = getUserDataPath();
  const port = getServerPort();

  // Ensure a stable JWT secret exists for agent authentication
  const secretsDir = join(dataDir, "secrets");
  const jwtSecretFile = join(secretsDir, "agent-jwt.key");
  mkdirSync(secretsDir, { recursive: true });
  if (!existsSync(jwtSecretFile)) {
    writeFileSync(jwtSecretFile, randomBytes(32).toString("base64url"), "utf-8");
  }
  process.env.ARKVO_AGENT_JWT_SECRET = readFileSync(jwtSecretFile, "utf-8").trim();

  process.env.ARKVO_SKILLS_DIR = join(process.resourcesPath, "skills");
  process.env.ARKVO_DEPLOYMENT_MODE = "local_trusted";
  process.env.ARKVO_HOST = "127.0.0.1";
  process.env.HOST = "127.0.0.1";
  process.env.ARKVO_PORT = String(port);
  process.env.PORT = String(port);
  process.env.ARKVO_EMBEDDED_POSTGRES_DATA_DIR = join(dataDir, "postgres-data");
  process.env.ARKVO_EMBEDDED_POSTGRES_PORT = "54329";
  process.env.ARKVO_MIGRATION_AUTO_APPLY = "true";
  process.env.ARKVO_MIGRATION_PROMPT = "never";
  process.env.ARKVO_DATABASE_BACKUP_ENABLED = "true";
  process.env.ARKVO_DB_BACKUP_ENABLED = "true";
  process.env.ARKVO_DATABASE_BACKUP_DIR = join(dataDir, "backups");
  process.env.ARKVO_DB_BACKUP_DIR = join(dataDir, "backups");

  // Safe mode: disable heartbeat scheduler to prevent agent-triggered crashes
  process.env.ARKVO_HEARTBEAT_SCHEDULER = safeMode ? "false" : "true";

  const uiDist = getUiDistPath();
  if (existsSync(uiDist)) {
    process.env.ARKVO_SERVE_UI = "true";
    process.env.SERVE_UI = "true";
    process.env.ARKVO_UI_DIST_DIR = uiDist;
  }

  const { startServer } = await import("@arkvo/server");
  serverInstance = await startServer();
}

function buildAppMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    { role: "fileMenu" },
    { role: "editMenu" },
    { role: "viewMenu" },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [
        {
          label: "Documentation",
          click: () => {
            if (mainWindow && serverInstance) {
              mainWindow.loadURL(`http://127.0.0.1:${serverInstance.listenPort}/docs`);
            }
          },
        },
        { type: "separator" },
        {
          label: "Learn More",
          click: () => void shell.openExternal("https://arkvo.app"),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------------------
// IPC handlers
// ---------------------------------------------------------------------------

// Native directory picker
ipcMain.handle("dialog:openDirectory", async () => {
  const win = BrowserWindow.getFocusedWindow();
  const result = await dialog.showOpenDialog(win ?? mainWindow!, {
    properties: ["openDirectory"],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

// Safe mode queries
ipcMain.handle("app:isSafeMode", () => isSafeModeActive());

ipcMain.handle("app:exitSafeMode", () => {
  clearSafeMode();
  app.relaunch();
  app.exit(0);
});

ipcMain.handle("app:getVersion", () => app.getVersion());

// ---------------------------------------------------------------------------
// Machine ID — stable hardware fingerprint for license activation
// ---------------------------------------------------------------------------

let cachedMachineId: string | null = null;

function getMachineId(): string {
  if (cachedMachineId) return cachedMachineId;

  // Combine stable hardware signals
  const parts: string[] = [];
  parts.push(hostname());
  const cpu = cpus();
  if (cpu.length > 0) parts.push(cpu[0].model);
  parts.push(String(cpu.length));

  // First non-internal MAC address
  const nets = networkInterfaces();
  for (const addrs of Object.values(nets)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (!addr.internal && addr.mac && addr.mac !== "00:00:00:00:00:00") {
        parts.push(addr.mac);
        break;
      }
    }
    if (parts.length > 3) break;
  }

  cachedMachineId = createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 32);
  return cachedMachineId;
}

function getMachineName(): string {
  return hostname();
}

ipcMain.handle("license:getMachineId", () => getMachineId());
ipcMain.handle("license:getMachineName", () => getMachineName());

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------

app.whenReady().then(async () => {
  const safeMode = isSafeModeActive();

  try {
    const setupWin = createSetupWindow();

    if (safeMode) {
      sendProgress(setupWin, "Starting in Safe Mode...", 10, "Heartbeats are disabled");
    }

    // ── Phase 1: Ensure Node.js runtime ──
    sendProgress(setupWin, "Checking Node.js runtime...", 5);
    await ensureNodeRuntime((progress: NodeInstallProgress) => {
      const basePercent = 5;
      const phasePercent = progress.percent * 0.35; // 5% → 40%
      sendProgress(
        setupWin,
        progress.phase === "downloading" ? "Downloading Node.js runtime..." :
        progress.phase === "extracting" ? "Installing Node.js runtime..." :
        "Verifying Node.js runtime...",
        basePercent + phasePercent,
        progress.detail,
      );
    });

    // ── Set up PATH with bundled node + tools ──
    setupPath(getToolBinDir());

    // ── Phase 2: Check & install CLI tools ──
    sendProgress(setupWin, "Checking AI tools...", 42);
    const toolStatus = await toolManager.checkAll();

    if (toolStatus.missing.length > 0) {
      const names = toolStatus.missing.join(", ");
      sendProgress(setupWin, `Installing ${names}...`, 45, "First launch only");
      await toolManager.installMissing(toolStatus.missing, (tool, progress) => {
        sendProgress(setupWin, `Installing ${tool}...`, 45 + progress * 25, tool);
      });
    }

    // ── Phase 3: Start server ──
    sendProgress(setupWin, safeMode ? "Starting server (safe mode)..." : "Starting Arkvo server...", 75, "Initializing database");
    await bootServer(safeMode);
    sendProgress(setupWin, "Almost ready...", 95);

    // ── Phase 4: Open main window ──
    setupWin.close();
    buildAppMenu();
    mainWindow = createWindow();
    const serverUrl = `http://127.0.0.1:${serverInstance!.listenPort}`;
    await mainWindow.loadURL(serverUrl);

    // Initialize auto-updater (only in packaged builds)
    if (app.isPackaged) {
      initAutoUpdater(mainWindow);
    }

    // If we got here without crashing, mark this as a clean startup
    if (!safeMode) {
      markCleanStartup();
    }

  } catch (err) {
    const message = err instanceof Error
      ? err.message
      : (err !== undefined && err !== null ? String(err) : "Unknown error (no details available)");
    const stack = err instanceof Error ? `\n${err.stack}` : "";
    console.error("Failed to start Arkvo:", err ?? "(undefined error)");
    appendCrashLog("startup", err ?? "undefined error — no error object was thrown");
    recordCrash();
    dialog.showErrorBox(
      "Arkvo - Startup Error",
      `Failed to start: ${message}${stack}\n\n` +
      `Please check the logs at:\n${getUserDataPath()}`
    );
    app.quit();
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0 && serverInstance) {
    mainWindow = createWindow();
    void mainWindow.loadURL(`http://127.0.0.1:${serverInstance.listenPort}`);
  }
});
