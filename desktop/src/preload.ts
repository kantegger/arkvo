import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("electronAPI", {
  onSetupProgress: (callback: (data: { status: string; percent: number; detail?: string }) => void) => {
    ipcRenderer.on("setup-progress", (_event, data) => callback(data));
  },
  getVersion: () => ipcRenderer.invoke("app:getVersion"),
  selectDirectory: () => ipcRenderer.invoke("dialog:openDirectory"),
  isSafeMode: () => ipcRenderer.invoke("app:isSafeMode"),
  exitSafeMode: () => ipcRenderer.invoke("app:exitSafeMode"),

  // Auto-update
  onUpdateStatus: (callback: (status: unknown) => void) => {
    ipcRenderer.on("update-status", (_event, status) => callback(status));
  },
  checkForUpdate: () => ipcRenderer.invoke("update:check"),
  downloadUpdate: () => ipcRenderer.invoke("update:download"),
  installUpdate: () => ipcRenderer.invoke("update:install"),
  getUpdateStatus: () => ipcRenderer.invoke("update:getStatus"),

  // License / device
  getMachineId: () => ipcRenderer.invoke("license:getMachineId"),
  getMachineName: () => ipcRenderer.invoke("license:getMachineName"),
});
