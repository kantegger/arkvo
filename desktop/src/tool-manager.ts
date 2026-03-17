import { execFile } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { getNodeBin, getNpmCliJs } from "./node-manager.js";

const execFileAsync = promisify(execFile);

/**
 * CLI tools that Arkvo agents need to function.
 * Each tool is an npm package that provides a CLI command.
 */
interface ToolDef {
  name: string;
  npmPackage: string;
  binary: string;
}

const TOOLS: ToolDef[] = [
  {
    name: "Claude Code",
    npmPackage: "@anthropic-ai/claude-code",
    binary: "claude",
  },
  {
    name: "Codex",
    npmPackage: "@openai/codex",
    binary: "codex",
  },
];

/**
 * Arkvo tools installation directory (~/.arkvo/tools/).
 */
function getToolsDir(): string {
  const base = process.env.ARKVO_TOOLS_DIR
    ?? (process.platform === "win32"
      ? join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "Arkvo", "tools")
      : join(homedir(), ".arkvo", "tools"));
  mkdirSync(base, { recursive: true });
  return base;
}

export function getToolBinDir(): string {
  const toolsDir = getToolsDir();
  return process.platform === "win32" ? toolsDir : join(toolsDir, "bin");
}

/**
 * Check if a tool binary exists in the Arkvo tools dir or system PATH.
 */
async function isBinaryAvailable(binary: string): Promise<boolean> {
  const toolBinDir = getToolBinDir();
  const localBin = process.platform === "win32"
    ? join(toolBinDir, `${binary}.cmd`)
    : join(toolBinDir, binary);

  if (existsSync(localBin)) return true;

  // Also check system PATH
  const cmd = process.platform === "win32" ? "where" : "which";
  try {
    await execFileAsync(cmd, [binary]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Install a single npm package using the managed Node.js runtime.
 * Calls `node.exe npm-cli.js install ...` directly — no .cmd, no shell.
 */
async function installPackage(
  npmPackage: string,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  const toolsDir = getToolsDir();
  const nodeBin = getNodeBin();
  const npmCliJs = getNpmCliJs();

  if (!existsSync(nodeBin)) {
    throw new Error(`Node.js not found at ${nodeBin}. Runtime may not be installed correctly.`);
  }
  if (!existsSync(npmCliJs)) {
    throw new Error(`npm not found at ${npmCliJs}. Runtime may not be installed correctly.`);
  }

  onProgress?.(0);

  // Call: node.exe /path/to/npm-cli.js install -g --prefix <toolsDir> <package>
  await execFileAsync(nodeBin, [npmCliJs, "install", "-g", "--prefix", toolsDir, npmPackage], {
    env: {
      ...process.env,
      npm_config_prefix: toolsDir,
    },
    timeout: 5 * 60 * 1000,
  }).catch((err: Error & { stderr?: string }) => {
    throw new Error(`Failed to install ${npmPackage}: ${err.stderr ?? err.message}`);
  });

  onProgress?.(1);
}

export type ToolCheckResult = {
  available: string[];
  missing: string[];
};

export type InstallProgressCallback = (toolName: string, progress: number) => void;

export const toolManager = {
  async checkAll(): Promise<ToolCheckResult> {
    const available: string[] = [];
    const missing: string[] = [];

    for (const tool of TOOLS) {
      const found = await isBinaryAvailable(tool.binary);
      (found ? available : missing).push(tool.name);
    }

    return { available, missing };
  },

  async installMissing(
    missingNames: string[],
    onProgress?: InstallProgressCallback,
  ): Promise<void> {
    const toInstall = TOOLS.filter((t) => missingNames.includes(t.name));

    for (let i = 0; i < toInstall.length; i++) {
      const tool = toInstall[i];
      await installPackage(tool.npmPackage, (fraction) => {
        const overall = (i + fraction) / toInstall.length;
        onProgress?.(tool.name, overall);
      });
    }
  },

  getToolDefinitions(): ToolDef[] {
    return [...TOOLS];
  },
};
