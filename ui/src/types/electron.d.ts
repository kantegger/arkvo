type UpdateStatus =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "available"; version: string }
  | { state: "not-available" }
  | { state: "downloading"; percent: number }
  | { state: "downloaded"; version: string }
  | { state: "error"; message: string };

interface ElectronAPI {
  onSetupProgress?: (callback: (data: { status: string; percent: number; detail?: string }) => void) => void;
  getVersion?: () => Promise<string>;
  selectDirectory?: () => Promise<string | null>;
  isSafeMode?: () => Promise<boolean>;
  exitSafeMode?: () => Promise<void>;
  onUpdateStatus?: (callback: (status: UpdateStatus) => void) => void;
  checkForUpdate?: () => Promise<void>;
  downloadUpdate?: () => Promise<void>;
  installUpdate?: () => Promise<void>;
  getUpdateStatus?: () => Promise<UpdateStatus>;
  getMachineId?: () => Promise<string>;
  getMachineName?: () => Promise<string>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export {};
