import { execFile } from "node:child_process";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
} from "node:fs";
import { homedir, platform, arch } from "node:os";
import { join, dirname } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/** Node.js LTS version to download */
const NODE_VERSION = "22.16.0";
const NODE_DIST_URL = "https://nodejs.org/dist";

function getArkvoDataDir(): string {
  if (process.platform === "win32") {
    return join(
      process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"),
      "Arkvo",
    );
  }
  return join(homedir(), ".arkvo");
}

/** Directory where the portable Node.js runtime lives. */
export function getNodeRuntimeDir(): string {
  return join(getArkvoDataDir(), "runtime", "node");
}

export function getNodeBin(): string {
  const dir = getNodeRuntimeDir();
  return process.platform === "win32"
    ? join(dir, "node.exe")
    : join(dir, "bin", "node");
}

/**
 * Get the npm CLI JS entry point.
 * We call `node.exe npm-cli.js` directly instead of using npm.cmd,
 * because Windows execFile cannot invoke .cmd files without shell,
 * and using shell causes path-with-spaces issues.
 */
export function getNpmCliJs(): string {
  const dir = getNodeRuntimeDir();
  // Windows: node_modules/npm/bin/npm-cli.js (flat layout)
  // macOS/Linux: lib/node_modules/npm/bin/npm-cli.js
  return process.platform === "win32"
    ? join(dir, "node_modules", "npm", "bin", "npm-cli.js")
    : join(dir, "lib", "node_modules", "npm", "bin", "npm-cli.js");
}

export function getNodeBinDir(): string {
  const dir = getNodeRuntimeDir();
  return process.platform === "win32" ? dir : join(dir, "bin");
}

/** Check if the portable Node.js is installed and functional. */
export async function isNodeInstalled(): Promise<boolean> {
  const nodeBin = getNodeBin();
  if (!existsSync(nodeBin)) return false;
  try {
    const { stdout } = await execFileAsync(nodeBin, ["--version"]);
    return stdout.trim().startsWith("v");
  } catch {
    return false;
  }
}

function getNodeDownloadInfo(): {
  url: string;
  ext: "zip" | "tar.gz";
  extractedDirName: string;
} {
  const os = platform();
  const cpu = arch();

  const nodePlatform =
    os === "win32" ? "win" : os === "darwin" ? "darwin" : "linux";
  const nodeArch = cpu === "arm64" ? "arm64" : "x64";
  const ext = os === "win32" ? "zip" : "tar.gz";
  const extractedDirName = `node-v${NODE_VERSION}-${nodePlatform}-${nodeArch}`;
  const url = `${NODE_DIST_URL}/v${NODE_VERSION}/${extractedDirName}.${ext}`;

  return { url, ext, extractedDirName };
}

/** Download a file with progress. */
async function downloadFile(
  url: string,
  dest: string,
  onProgress?: (downloaded: number, total: number) => void,
): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed: ${res.status} ${res.statusText}`);

  const total = Number(res.headers.get("content-length") ?? 0);
  let downloaded = 0;
  const writer = createWriteStream(dest);
  const reader = res.body?.getReader();
  if (!reader) throw new Error("No response body");

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      writer.write(Buffer.from(value));
      downloaded += value.byteLength;
      onProgress?.(downloaded, total);
    }
  } finally {
    writer.end();
    await new Promise<void>((resolve, reject) => {
      writer.on("finish", resolve);
      writer.on("error", reject);
    });
  }
}

export type NodeInstallProgress = {
  phase: "downloading" | "extracting" | "verifying";
  percent: number;
  detail?: string;
};

/** Download and install portable Node.js. */
export async function installNodeRuntime(
  onProgress?: (p: NodeInstallProgress) => void,
): Promise<void> {
  const { url, ext, extractedDirName } = getNodeDownloadInfo();
  const runtimeDir = getNodeRuntimeDir();
  const parentDir = dirname(runtimeDir);
  mkdirSync(parentDir, { recursive: true });

  const tempArchive = join(parentDir, `node-download.${ext}`);
  const tempExtractDir = join(parentDir, "node-extract-tmp");

  try {
    // Clean up leftover temp files
    if (existsSync(tempArchive)) rmSync(tempArchive, { force: true });
    if (existsSync(tempExtractDir))
      rmSync(tempExtractDir, { recursive: true, force: true });
    mkdirSync(tempExtractDir, { recursive: true });

    // ── Download ──
    onProgress?.({ phase: "downloading", percent: 0, detail: `Node.js v${NODE_VERSION}` });
    await downloadFile(url, tempArchive, (dl, total) => {
      const pct = total > 0 ? Math.round((dl / total) * 60) : 0;
      const mb = (dl / 1048576).toFixed(1);
      const totalMb = total > 0 ? (total / 1048576).toFixed(1) : "?";
      onProgress?.({ phase: "downloading", percent: pct, detail: `${mb}MB / ${totalMb}MB` });
    });

    // ── Extract ──
    onProgress?.({ phase: "extracting", percent: 65, detail: "Unpacking Node.js" });
    if (ext === "zip") {
      await execFileAsync("powershell.exe", [
        "-NoProfile", "-Command",
        `Expand-Archive -Path '${tempArchive}' -DestinationPath '${tempExtractDir}' -Force`,
      ], { timeout: 120_000 });
    } else {
      await execFileAsync("tar", ["xzf", tempArchive, "-C", tempExtractDir], {
        timeout: 120_000,
      });
    }

    // Find the extracted node directory
    const extracted = join(tempExtractDir, extractedDirName);
    if (!existsSync(extracted)) {
      // Fallback: maybe it extracted with a slightly different name
      const entries = readdirSync(tempExtractDir);
      const nodeDir = entries.find((e) => e.startsWith("node-"));
      if (!nodeDir) throw new Error("Node.js extraction failed: no node directory found");
      renameSync(join(tempExtractDir, nodeDir), extracted);
    }

    // Move to final location
    if (existsSync(runtimeDir)) rmSync(runtimeDir, { recursive: true, force: true });
    renameSync(extracted, runtimeDir);

    // ── Verify ──
    onProgress?.({ phase: "verifying", percent: 90, detail: "Checking installation" });
    const nodeBin = getNodeBin();
    if (!existsSync(nodeBin)) throw new Error(`Node binary not found at: ${nodeBin}`);

    const { stdout } = await execFileAsync(nodeBin, ["--version"]);
    if (!stdout.trim().startsWith("v")) {
      throw new Error(`Unexpected node output: ${stdout.trim()}`);
    }

    onProgress?.({ phase: "verifying", percent: 100, detail: `Node.js ${stdout.trim()} ready` });
  } finally {
    if (existsSync(tempArchive)) rmSync(tempArchive, { force: true });
    if (existsSync(tempExtractDir))
      rmSync(tempExtractDir, { recursive: true, force: true });
  }
}

/** Ensure Node.js runtime is available. Downloads if missing. */
export async function ensureNodeRuntime(
  onProgress?: (p: NodeInstallProgress) => void,
): Promise<void> {
  if (await isNodeInstalled()) return;
  await installNodeRuntime(onProgress);
}

/** Prepend bundled Node.js and tools to PATH. */
export function setupPath(toolsBinDir: string): void {
  const nodeBinDir = getNodeBinDir();
  const sep = process.platform === "win32" ? ";" : ":";
  const current = process.env.PATH ?? "";
  const prepend: string[] = [];
  if (!current.includes(nodeBinDir)) prepend.push(nodeBinDir);
  if (!current.includes(toolsBinDir)) prepend.push(toolsBinDir);
  if (prepend.length > 0) {
    process.env.PATH = [...prepend, current].join(sep);
  }
}
