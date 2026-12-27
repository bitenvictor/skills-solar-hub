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
