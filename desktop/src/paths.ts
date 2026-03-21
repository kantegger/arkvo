import { app } from "electron";
import { join } from "node:path";
import { homedir } from "node:os";
import { mkdirSync } from "node:fs";

const DEFAULT_PORT = 3100;

/**
 * Returns the user data directory for Arkvo.
 * Uses a clean path without '@' to avoid issues with PostgreSQL initdb
 * and other tools that cannot handle special characters in paths.
 * - Windows: %APPDATA%/Arkvo
 * - macOS: ~/Library/Application Support/Arkvo
 * - Linux: ~/.config/Arkvo
 */
export function getUserDataPath(): string {
  let dir: string;
  if (process.platform === "win32") {
    dir = join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "Arkvo");
  } else if (process.platform === "darwin") {
    dir = join(homedir(), "Library", "Application Support", "Arkvo");
  } else {
    dir = join(homedir(), ".config", "Arkvo");
  }
  mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Returns the directory where CLI tools (claude, codex, etc.) are installed.
 * ~/.arkvo/tools/
 */
export function getToolsPath(): string {
  const dir = join(getUserDataPath(), "tools");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Returns the server port (configurable via env, defaults to 3100).
 */
export function getServerPort(): number {
  const envPort = process.env.ARKVO_PORT;
  if (envPort) {
    const parsed = Number.parseInt(envPort, 10);
    if (Number.isFinite(parsed) && parsed > 0 && parsed < 65536) return parsed;
  }
  return DEFAULT_PORT;
}
