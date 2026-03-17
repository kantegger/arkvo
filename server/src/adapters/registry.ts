import type { ServerAdapterModule } from "./types.js";
import {
  execute as claudeExecute,
  testEnvironment as claudeTestEnvironment,
  sessionCodec as claudeSessionCodec,
} from "@arkvo/adapter-claude-local/server";
import { agentConfigurationDoc as claudeAgentConfigurationDoc, models as claudeModels } from "@arkvo/adapter-claude-local";
import {
  execute as codexExecute,
  testEnvironment as codexTestEnvironment,
  sessionCodec as codexSessionCodec,
} from "@arkvo/adapter-codex-local/server";
import { agentConfigurationDoc as codexAgentConfigurationDoc, models as codexModels } from "@arkvo/adapter-codex-local";
import {
  execute as cursorExecute,
  testEnvironment as cursorTestEnvironment,
  sessionCodec as cursorSessionCodec,
} from "@arkvo/adapter-cursor-local/server";
import { agentConfigurationDoc as cursorAgentConfigurationDoc, models as cursorModels } from "@arkvo/adapter-cursor-local";
import {
  execute as openCodeExecute,
  testEnvironment as openCodeTestEnvironment,
  sessionCodec as openCodeSessionCodec,
  listOpenCodeModels,
} from "@arkvo/adapter-opencode-local/server";
import {
  agentConfigurationDoc as openCodeAgentConfigurationDoc,
} from "@arkvo/adapter-opencode-local";
import {
  execute as openclawGatewayExecute,
  testEnvironment as openclawGatewayTestEnvironment,
} from "@arkvo/adapter-openclaw-gateway/server";
import {
  agentConfigurationDoc as openclawGatewayAgentConfigurationDoc,
  models as openclawGatewayModels,
} from "@arkvo/adapter-openclaw-gateway";
import { listCodexModels } from "./codex-models.js";
import { listCursorModels } from "./cursor-models.js";
import {
  execute as piExecute,
  testEnvironment as piTestEnvironment,
  sessionCodec as piSessionCodec,
  listPiModels,
} from "@arkvo/adapter-pi-local/server";
import {
  agentConfigurationDoc as piAgentConfigurationDoc,
} from "@arkvo/adapter-pi-local";
import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { processAdapter } from "./process/index.js";
import { httpAdapter } from "./http/index.js";

const claudeLocalAdapter: ServerAdapterModule = {
  type: "claude_local",
  execute: claudeExecute,
  testEnvironment: claudeTestEnvironment,
  sessionCodec: claudeSessionCodec,
  models: claudeModels,
  supportsLocalAgentJwt: true,
  agentConfigurationDoc: claudeAgentConfigurationDoc,
};

const codexLocalAdapter: ServerAdapterModule = {
  type: "codex_local",
  execute: codexExecute,
  testEnvironment: codexTestEnvironment,
  sessionCodec: codexSessionCodec,
  models: codexModels,
  listModels: listCodexModels,
  supportsLocalAgentJwt: true,
  agentConfigurationDoc: codexAgentConfigurationDoc,
};

const cursorLocalAdapter: ServerAdapterModule = {
  type: "cursor",
  execute: cursorExecute,
  testEnvironment: cursorTestEnvironment,
  sessionCodec: cursorSessionCodec,
  models: cursorModels,
  listModels: listCursorModels,
  supportsLocalAgentJwt: true,
  agentConfigurationDoc: cursorAgentConfigurationDoc,
};

const openclawGatewayAdapter: ServerAdapterModule = {
  type: "openclaw_gateway",
  execute: openclawGatewayExecute,
  testEnvironment: openclawGatewayTestEnvironment,
  models: openclawGatewayModels,
  supportsLocalAgentJwt: false,
  agentConfigurationDoc: openclawGatewayAgentConfigurationDoc,
};

const openCodeLocalAdapter: ServerAdapterModule = {
  type: "opencode_local",
  execute: openCodeExecute,
  testEnvironment: openCodeTestEnvironment,
  sessionCodec: openCodeSessionCodec,
  models: [],
  listModels: listOpenCodeModels,
  supportsLocalAgentJwt: true,
  agentConfigurationDoc: openCodeAgentConfigurationDoc,
};

const piLocalAdapter: ServerAdapterModule = {
  type: "pi_local",
  execute: piExecute,
  testEnvironment: piTestEnvironment,
  sessionCodec: piSessionCodec,
  models: [],
  listModels: listPiModels,
  supportsLocalAgentJwt: true,
  agentConfigurationDoc: piAgentConfigurationDoc,
};

const adaptersByType = new Map<string, ServerAdapterModule>(
  [
    claudeLocalAdapter,
    codexLocalAdapter,
    openCodeLocalAdapter,
    piLocalAdapter,
    cursorLocalAdapter,
    openclawGatewayAdapter,
    processAdapter,
    httpAdapter,
  ].map((a) => [a.type, a]),
);

export function getServerAdapter(type: string): ServerAdapterModule {
  const adapter = adaptersByType.get(type);
  if (!adapter) {
    // Fall back to process adapter for unknown types
    return processAdapter;
  }
  return adapter;
}

export async function listAdapterModels(type: string): Promise<{ id: string; label: string }[]> {
  const adapter = adaptersByType.get(type);
  if (!adapter) return [];
  if (adapter.listModels) {
    const discovered = await adapter.listModels();
    if (discovered.length > 0) return discovered;
  }
  return adapter.models ?? [];
}

export function listServerAdapters(): ServerAdapterModule[] {
  return Array.from(adaptersByType.values());
}

export function findServerAdapter(type: string): ServerAdapterModule | null {
  return adaptersByType.get(type) ?? null;
}

// ---------------------------------------------------------------------------
// Plugin registration API
// ---------------------------------------------------------------------------

const builtinTypes = new Set(adaptersByType.keys());

export function registerAdapter(adapter: ServerAdapterModule): void {
  if (!adapter.type) throw new Error("Adapter plugin must have a `type` property");
  if (!adapter.execute) throw new Error(`Adapter plugin "${adapter.type}" must have an \`execute\` method`);
  if (!adapter.testEnvironment) throw new Error(`Adapter plugin "${adapter.type}" must have a \`testEnvironment\` method`);
  adaptersByType.set(adapter.type, adapter);
}

export function unregisterAdapter(type: string): boolean {
  if (builtinTypes.has(type)) return false;
  return adaptersByType.delete(type);
}

export function isRegisteredAdapterType(type: string): boolean {
  return adaptersByType.has(type);
}

export function listRegisteredAdapterTypes(): string[] {
  return Array.from(adaptersByType.keys());
}

// ---------------------------------------------------------------------------
// Plugin loader — dynamically imports adapter modules from file paths/dirs
// ---------------------------------------------------------------------------

interface AdapterPluginEntry {
  /** Absolute path to a .js/.ts module, or an npm package name */
  module: string;
  /** Optional override for the adapter type key */
  type?: string;
}

function isServerAdapterModule(obj: unknown): obj is ServerAdapterModule {
  if (!obj || typeof obj !== "object") return false;
  const m = obj as Record<string, unknown>;
  return typeof m.type === "string" && typeof m.execute === "function" && typeof m.testEnvironment === "function";
}

export async function loadAdapterPlugins(
  plugins: AdapterPluginEntry[],
  log?: (level: "info" | "warn" | "error", msg: string) => void,
): Promise<{ loaded: string[]; errors: Array<{ module: string; error: string }> }> {
  const loaded: string[] = [];
  const errors: Array<{ module: string; error: string }> = [];

  for (const entry of plugins) {
    try {
      let modulePath = entry.module;

      // Resolve relative paths against cwd
      if (modulePath.startsWith(".") || modulePath.startsWith("/") || /^[A-Za-z]:/.test(modulePath)) {
        modulePath = resolve(modulePath);
        if (!existsSync(modulePath)) {
          const msg = `Plugin path not found: ${modulePath}`;
          errors.push({ module: entry.module, error: msg });
          log?.("error", msg);
          continue;
        }
        modulePath = pathToFileURL(modulePath).href;
      }

      const mod = await import(modulePath);
      const adapter: ServerAdapterModule | undefined =
        isServerAdapterModule(mod.default) ? mod.default :
        isServerAdapterModule(mod.adapter) ? mod.adapter :
        isServerAdapterModule(mod) ? mod :
        undefined;

      if (!adapter) {
        const msg = `Plugin "${entry.module}" does not export a valid ServerAdapterModule (must export default, .adapter, or top-level with type/execute/testEnvironment)`;
        errors.push({ module: entry.module, error: msg });
        log?.("error", msg);
        continue;
      }

      if (entry.type) {
        (adapter as { type: string }).type = entry.type;
      }

      registerAdapter(adapter);
      loaded.push(adapter.type);
      log?.("info", `Loaded adapter plugin: ${adapter.type} (from ${entry.module})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push({ module: entry.module, error: msg });
      log?.("error", `Failed to load adapter plugin "${entry.module}": ${msg}`);
    }
  }

  return { loaded, errors };
}
