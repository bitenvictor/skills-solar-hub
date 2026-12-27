import { contextBridge, ipcRenderer } from 'electron';

const desktopHub = {
  isDesktop: true as const,
  getAlwaysOnTop: (): Promise<boolean> =>
    ipcRenderer.invoke('desktop:get-always-on-top'),
  setAlwaysOnTop: (value: boolean): Promise<boolean> =>
    ipcRenderer.invoke('desktop:set-always-on-top', value),
  toggleCompactMode: (): Promise<boolean> =>
    ipcRenderer.invoke('desktop:toggle-compact'),
  minimizeToTray: (): Promise<void> =>
    ipcRenderer.invoke('desktop:minimize-to-tray'),
  pickFolder: (): Promise<string | null> =>
    ipcRenderer.invoke('desktop:pick-folder'),
  revealInExplorer: (filePath: string): Promise<void> =>
    ipcRenderer.invoke('desktop:reveal-in-explorer', filePath),
  getAppVersion: (): Promise<string> =>
    ipcRenderer.invoke('desktop:get-app-version'),
  checkForUpdates: () =>
    ipcRenderer.invoke('desktop:check-updates'),
  downloadAndInstallUpdate: (downloadUrl: string, assetName: string): Promise<void> =>
    ipcRenderer.invoke('desktop:install-update', downloadUrl, assetName),
  onUpdateProgress: (
    cb: (progress: { status: 'downloading' | 'installing' | 'error'; percent: number; message?: string }) => void
  ): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      progress: { status: 'downloading' | 'installing' | 'error'; percent: number; message?: string }
    ) => {
      cb(progress);
    };
    ipcRenderer.on('desktop:update-progress', listener);
    return () => {
      ipcRenderer.removeListener('desktop:update-progress', listener);
    };
  },
  onAlwaysOnTopChanged: (cb: (value: boolean) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, value: boolean) => {
      cb(value);
    };
    ipcRenderer.on('desktop:always-on-top-changed', listener);
    return () => {
      ipcRenderer.removeListener('desktop:always-on-top-changed', listener);
    };
  },
  onCompactModeChanged: (cb: (value: boolean) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, value: boolean) => {
      cb(value);
    };
    ipcRenderer.on('desktop:compact-mode-changed', listener);
    return () => {
      ipcRenderer.removeListener('desktop:compact-mode-changed', listener);
    };
  },
};

contextBridge.exposeInMainWorld('desktopHub', desktopHub);
