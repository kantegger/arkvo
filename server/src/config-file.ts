import fs from "node:fs";
import { arkvoConfigSchema, type ArkvoConfig } from "@arkvo/shared";
import { resolveArkvoConfigPath } from "./paths.js";

export function readConfigFile(): ArkvoConfig | null {
  const configPath = resolveArkvoConfigPath();

  if (!fs.existsSync(configPath)) return null;

  try {
    const raw = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    return arkvoConfigSchema.parse(raw);
  } catch {
    return null;
  }
}
