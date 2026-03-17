import { execFileSync } from "node:child_process";
import { resolve, join } from "node:path";
import { existsSync } from "node:fs";

/**
 * electron-builder afterPack hook — embed the custom icon into the exe via rcedit.
 * Needed because signAndEditExecutable is false (winCodeSign fails without admin symlink rights).
 */
export default async function afterPack(context) {
  if (context.electronPlatformName !== "win32") return;

  const exePath = join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const iconPath = resolve(import.meta.dirname, "../resources/icon.ico");

  // Find rcedit.exe bundled with electron-winstaller
  const candidates = [
    resolve(import.meta.dirname, "../../node_modules/.pnpm/electron-winstaller@5.4.0/node_modules/electron-winstaller/vendor/rcedit.exe"),
    resolve(import.meta.dirname, "../../node_modules/electron-winstaller/vendor/rcedit.exe"),
  ];
  const rcedit = candidates.find((p) => existsSync(p));
  if (!rcedit) {
    console.warn("afterPack: rcedit.exe not found, skipping icon embed");
    return;
  }

  execFileSync(rcedit, [exePath, "--set-icon", iconPath]);
  console.log(`afterPack: icon set on ${exePath}`);
}
