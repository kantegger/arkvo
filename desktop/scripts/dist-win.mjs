/**
 * Full Windows distribution build:
 *   1. esbuild (bundle main + preload)
 *   2. electron-builder --dir (package to directory only, no installer)
 *   3. rcedit (patch custom icon into Arkvo.exe)
 *   4. electron-builder (generate NSIS installer from patched directory)
 *
 * electron-builder uses signAndEditExecutable: false to skip the winCodeSign
 * download (which fails on Windows due to macOS symlinks in the archive).
 * We run rcedit between the pack and installer steps so the NSIS checksum
 * is computed against the patched exe.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { homedir } from "node:os";

const ROOT = resolve(import.meta.dirname, "..");
const ICON = resolve(ROOT, "resources/icon.ico");
const RELEASE = resolve(ROOT, "release");

// ── Step 1: Build ──
console.log("\n[1/4] Building desktop bundle...");
execFileSync("node", ["esbuild.config.mjs"], { cwd: ROOT, stdio: "inherit" });

// ── Step 2: electron-builder --dir (pack only, no installer) ──
console.log("\n[2/4] Packaging app directory...");
execFileSync(resolve(ROOT, "node_modules/.bin/electron-builder.cmd"), ["--win", "--dir"], {
  cwd: ROOT,
  stdio: "inherit",
  shell: true,
});

// ── Step 2b: Write app-update.yml (electron-updater needs this at runtime) ──
const resourcesDir = join(RELEASE, "win-unpacked", "resources");
if (existsSync(resourcesDir)) {
  writeFileSync(
    join(resourcesDir, "app-update.yml"),
    "provider: generic\nurl: https://releases.arkvo.app/desktop\nupdaterCacheDirName: \"@arkvo/desktop-updater\"\n",
    "utf8",
  );
  console.log("  ✓ app-update.yml written to resources/");
}

// ── Step 3: Patch icon with rcedit ──
console.log("\n[3/4] Patching icon with rcedit...");

function findRcedit() {
  const cacheBase = join(
    process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"),
    "electron-builder",
    "Cache",
    "winCodeSign",
  );
  if (existsSync(cacheBase)) {
    for (const entry of readdirSync(cacheBase)) {
      const candidate = join(cacheBase, entry, "rcedit-x64.exe");
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

const rcedit = findRcedit();
const mainExe = join(RELEASE, "win-unpacked", "Arkvo.exe");

if (!rcedit) {
  console.warn("⚠ rcedit not found — skipping icon patch.");
} else if (!existsSync(mainExe)) {
  console.warn("⚠ Arkvo.exe not found at", mainExe);
} else {
  console.log(`  → ${mainExe}`);
  execFileSync(rcedit, [mainExe, "--set-icon", ICON], { stdio: "inherit" });
  console.log("  ✓ Icon patched.");
}

// ── Step 4: Generate NSIS installer from the (now patched) directory ──
console.log("\n[4/4] Building NSIS installer...");
execFileSync(resolve(ROOT, "node_modules/.bin/electron-builder.cmd"), ["--win", "--prepackaged", "release/win-unpacked"], {
  cwd: ROOT,
  stdio: "inherit",
  shell: true,
});

console.log("\n✓ Windows distribution complete.");
