/** License tiers and their default limits. */
export const LICENSE_TIERS = {
  trial: { label: "Trial", maxAgents: 5, maxCompanies: 1, maxDevices: 1 },
  starter: { label: "Starter", maxAgents: 15, maxCompanies: 3, maxDevices: 1 },
  pro: { label: "Pro", maxAgents: 50, maxCompanies: 5, maxDevices: 1 },
  enterprise: { label: "Enterprise", maxAgents: 9999, maxCompanies: 9999, maxDevices: 10 },
} as const;

export type LicenseTier = keyof typeof LICENSE_TIERS;

/** The decoded payload inside a signed license key. */
export interface LicensePayload {
  /** License ID */
  id: string;
  /** Tier name */
  tier: LicenseTier;
  /** Maximum agents allowed */
  maxAgents: number;
  /** Maximum companies allowed (optional — falls back to tier default) */
  maxCompanies?: number;
  /** Maximum devices allowed (optional — falls back to tier default) */
  maxDevices?: number;
  /** Licensee display name */
  name: string;
  /** Licensee email */
  email: string;
  /** Unix timestamp – issued at */
  iat: number;
  /** Unix timestamp – expires at */
  exp: number;
}

/** License status returned to the UI. */
export interface LicenseStatus {
  active: boolean;
  tier: LicenseTier;
  tierLabel: string;
  maxAgents: number;
  currentAgents: number;
  maxCompanies: number;
  currentCompanies: number;
  licenseeName: string | null;
  licenseeEmail: string | null;
  expiresAt: string | null;
  expired: boolean;
  /** Device activation info (only populated when activation API is available) */
  maxDevices: number;
  currentDevices: number;
  devices: LicenseDevice[];
  currentMachineId: string | null;
}

/** A device activated for a license. */
export interface LicenseDevice {
  machineId: string;
  machineName: string;
  activatedAt: string;
  isCurrent: boolean;
}
