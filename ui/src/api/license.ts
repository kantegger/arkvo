import type { LicenseStatus } from "@arkvo/shared";
import { api } from "./client";

async function getMachineInfo(): Promise<{ machineId: string; machineName: string } | null> {
  if (!window.electronAPI?.getMachineId) return null;
  try {
    const [machineId, machineName] = await Promise.all([
      window.electronAPI.getMachineId(),
      window.electronAPI.getMachineName?.() ?? "Unknown",
    ]);
    return { machineId, machineName };
  } catch {
    return null;
  }
}

export const licenseApi = {
  // Instance-level endpoints
  getStatus: async () => {
    const info = await getMachineInfo();
    const params = info ? `?machineId=${encodeURIComponent(info.machineId)}` : "";
    return api.get<LicenseStatus>(`/license${params}`);
  },

  activate: async (key: string) => {
    const info = await getMachineInfo();
    return api.post<LicenseStatus>("/license", {
      key,
      machineId: info?.machineId,
      machineName: info?.machineName,
    });
  },

  deactivate: async () => {
    const info = await getMachineInfo();
    const params = info ? `?machineId=${encodeURIComponent(info.machineId)}` : "";
    return api.delete<LicenseStatus>(`/license${params}`);
  },

  releaseDevice: async (targetMachineId: string) => {
    const info = await getMachineInfo();
    return api.post<LicenseStatus>("/license/release-device", {
      targetMachineId,
      machineId: info?.machineId,
    });
  },
};
