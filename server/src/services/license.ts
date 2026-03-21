import { verify } from "node:crypto";
import { eq, and, ne, count } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import { licenses, agents, companies } from "@arkvo/db";
import { LICENSE_TIERS, type LicenseTier, type LicensePayload, type LicenseStatus, type LicenseDevice } from "@arkvo/shared";

// ── Ed25519 Public Key ────────────────────────────────────────────────
// Only the public key is embedded here. The private key lives in our
// internal key-generation tool and never leaves our systems.
// Replace this with your actual public key after running generate-license-key.ts
const LICENSE_PUBLIC_KEY = process.env.ARKVO_LICENSE_PUBLIC_KEY ?? `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAky5Li5dvKIE3OSlk0FhzyHGnPVxLVshYh6fMNCl8RTA=
-----END PUBLIC KEY-----`;

// ── Activation API ───────────────────────────────────────────────────
const ACTIVATION_API_URL = process.env.ARKVO_ACTIVATION_API_URL ?? "https://license-api.arkvo.app";

interface ActivationApiResponse {
  ok: boolean;
  error?: string;
  devices?: { machineId: string; machineName: string; activatedAt: string }[];
  maxDevices?: number;
}

async function callActivationApi(
  path: string,
  body: Record<string, string>,
): Promise<ActivationApiResponse> {
  try {
    const resp = await fetch(`${ACTIVATION_API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return (await resp.json()) as ActivationApiResponse;
  } catch {
    // Activation API unreachable — allow offline usage
    return { ok: true };
  }
}

// ── Defaults for unlicensed / trial ───────────────────────────────────
const TRIAL_STATUS: Omit<LicenseStatus, "currentAgents" | "currentCompanies"> = {
  active: true,
  tier: "trial",
  tierLabel: LICENSE_TIERS.trial.label,
  maxAgents: LICENSE_TIERS.trial.maxAgents,
  maxCompanies: LICENSE_TIERS.trial.maxCompanies,
  licenseeName: null,
  licenseeEmail: null,
  expiresAt: null,
  expired: false,
  maxDevices: LICENSE_TIERS.trial.maxDevices,
  currentDevices: 0,
  devices: [],
  currentMachineId: null,
};

// ── Key verification ──────────────────────────────────────────────────

/**
 * Decode and verify a license key.
 *
 * Key format: `ARKVO-<base64url(JSON payload)>.<base64url(Ed25519 signature)>`
 *
 * Returns the decoded payload if valid, or null if the key is invalid.
 */
export function verifyLicenseKey(key: string): LicensePayload | null {
  try {
    const trimmed = key.trim();
    const withoutPrefix = trimmed.startsWith("ARKVO-") ? trimmed.slice(6) : trimmed;
    const [payloadB64, signatureB64] = withoutPrefix.split(".");
    if (!payloadB64 || !signatureB64) return null;

    const payloadBuf = Buffer.from(payloadB64, "base64url");
    const signatureBuf = Buffer.from(signatureB64, "base64url");

    // Verify Ed25519 signature
    const valid = verify(null, payloadBuf, LICENSE_PUBLIC_KEY, signatureBuf);
    if (!valid) return null;

    const payload: LicensePayload = JSON.parse(payloadBuf.toString("utf-8"));

    // Basic shape validation
    if (!payload.id || !payload.tier || !payload.exp) return null;

    return payload;
  } catch {
    return null;
  }
}

// ── Service ───────────────────────────────────────────────────────────

export function licenseService(db: Db) {
  /**
   * Count active (non-archived) agents for a company.
   */
  async function countAgents(companyId: string): Promise<number> {
    const [row] = await db
      .select({ count: count() })
      .from(agents)
      .where(and(
        eq(agents.companyId, companyId),
        ne(agents.status, "archived"),
        ne(agents.status, "terminated"),
      ));
    return row?.count ?? 0;
  }

  /**
   * Count total active (non-archived) agents across all companies.
   */
  async function countAllAgents(): Promise<number> {
    const [row] = await db
      .select({ count: count() })
      .from(agents)
      .where(and(
        ne(agents.status, "archived"),
        ne(agents.status, "terminated"),
      ));
    return row?.count ?? 0;
  }

  /**
   * Count active (non-archived) companies across the instance.
   */
  async function countCompanies(): Promise<number> {
    const [row] = await db
      .select({ count: count() })
      .from(companies)
      .where(ne(companies.status, "archived"));
    return row?.count ?? 0;
  }

  /**
   * Get the singleton instance license row, or null if none.
   */
  async function getLicenseRow() {
    const rows = await db.select().from(licenses).limit(1);
    return rows[0] ?? null;
  }

  /**
   * Get the current instance-level license status.
   * When machineId is provided, device info is fetched from activation API.
   */
  async function getStatus(machineId?: string): Promise<LicenseStatus> {
    const [currentAgents, currentCompanies] = await Promise.all([
      countAllAgents(),
      countCompanies(),
    ]);

    const row = await getLicenseRow();

    if (!row) {
      return { ...TRIAL_STATUS, currentAgents, currentCompanies, currentMachineId: machineId ?? null };
    }

    const expired = row.expiresAt ? new Date(row.expiresAt) < new Date() : false;
    const tier = row.tier as LicenseTier;
    const tierInfo = LICENSE_TIERS[tier] ?? LICENSE_TIERS.trial;

    // Fetch device info from activation API if we have a key
    let devices: LicenseDevice[] = [];
    let maxDevices: number = tierInfo.maxDevices;

    if (row.licenseKey) {
      const apiResult = await callActivationApi("/devices", { key: row.licenseKey });
      if (apiResult.ok && apiResult.devices) {
        devices = apiResult.devices.map((d) => ({
          ...d,
          isCurrent: d.machineId === machineId,
        }));
      }
      if (apiResult.maxDevices != null) {
        maxDevices = apiResult.maxDevices;
      }
    }

    return {
      active: !expired,
      tier,
      tierLabel: tierInfo.label,
      maxAgents: row.maxAgents,
      maxCompanies: tierInfo.maxCompanies,
      currentAgents,
      currentCompanies,
      licenseeName: row.licenseeName,
      licenseeEmail: row.licenseeEmail,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      expired,
      maxDevices,
      currentDevices: devices.length,
      devices,
      currentMachineId: machineId ?? null,
    };
  }

  /**
   * Activate a license key for the instance.
   * When machineId/machineName are provided, also registers the device with the activation API.
   */
  async function activate(
    key: string,
    machineId?: string,
    machineName?: string,
  ): Promise<{ ok: true; status: LicenseStatus } | { ok: false; error: string }> {
    const payload = verifyLicenseKey(key);
    if (!payload) {
      return { ok: false, error: "Invalid license key. Please check and try again." };
    }

    // Check expiry
    if (payload.exp * 1000 < Date.now()) {
      return { ok: false, error: "This license key has expired." };
    }

    const tier = payload.tier as LicenseTier;
    const tierInfo = LICENSE_TIERS[tier];
    if (!tierInfo) {
      return { ok: false, error: `Unknown license tier: ${payload.tier}` };
    }

    // Call activation API to register device (if machineId provided)
    if (machineId) {
      const apiResult = await callActivationApi("/activate", {
        key: key.trim(),
        machineId,
        machineName: machineName ?? "Unknown",
      });
      if (!apiResult.ok && apiResult.error) {
        return { ok: false, error: apiResult.error };
      }
    }

    // Upsert: delete all existing, insert new
    await db.delete(licenses);
    await db.insert(licenses).values({
      companyId: null,
      licenseKey: key.trim(),
      tier,
      maxAgents: payload.maxAgents,
      licenseeName: payload.name,
      licenseeEmail: payload.email,
      issuedAt: new Date(payload.iat * 1000),
      expiresAt: new Date(payload.exp * 1000),
    });

    const status = await getStatus(machineId);
    return { ok: true, status };
  }

  /**
   * Deactivate license (revert to trial).
   * When machineId is provided, also removes device from activation API.
   */
  async function deactivate(machineId?: string): Promise<LicenseStatus> {
    const row = await getLicenseRow();
    if (row?.licenseKey && machineId) {
      await callActivationApi("/deactivate", { key: row.licenseKey, machineId });
    }
    await db.delete(licenses);
    return getStatus(machineId);
  }

  /**
   * Release a specific device from the current license.
   */
  async function releaseDevice(
    targetMachineId: string,
    currentMachineId?: string,
  ): Promise<LicenseStatus> {
    const row = await getLicenseRow();
    if (row?.licenseKey) {
      await callActivationApi("/release", { key: row.licenseKey, targetMachineId });
    }
    return getStatus(currentMachineId);
  }

  /**
   * Check whether a company can create one more agent.
   * Checks the per-company agent count against the instance license maxAgents.
   */
  async function canCreateAgent(companyId: string): Promise<{ allowed: true } | { allowed: false; reason: string }> {
    const status = await getStatus();

    if (status.expired) {
      return {
        allowed: false,
        reason: `License expired. Please renew your ${status.tierLabel} license to create more agents.`,
      };
    }

    const companyAgents = await countAgents(companyId);
    if (companyAgents >= status.maxAgents) {
      return {
        allowed: false,
        reason: `Agent limit reached (${companyAgents}/${status.maxAgents}). Upgrade your license to add more agents.`,
      };
    }

    return { allowed: true };
  }

  /**
   * Check whether the instance can create one more company.
   */
  async function canCreateCompany(): Promise<{ allowed: true } | { allowed: false; reason: string }> {
    const status = await getStatus();

    if (status.currentCompanies >= status.maxCompanies) {
      return {
        allowed: false,
        reason: `Company limit reached (${status.currentCompanies}/${status.maxCompanies}). Upgrade your license to create more companies.`,
      };
    }

    return { allowed: true };
  }

  return { getStatus, activate, deactivate, releaseDevice, canCreateAgent, canCreateCompany, countAgents, countCompanies };
}

export type LicenseService = ReturnType<typeof licenseService>;
