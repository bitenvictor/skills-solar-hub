import type { UpdateCheckResult, UpdateProgress } from '../../shared/types';

export interface DesktopHubAPI {
  isDesktop: true;
  getAlwaysOnTop: () => Promise<boolean>;
  setAlwaysOnTop: (value: boolean) => Promise<boolean>;
  toggleCompactMode: () => Promise<boolean>;
  minimizeToTray: () => Promise<void>;
  pickFolder: () => Promise<string | null>;
  revealInExplorer: (filePath: string) => Promise<void>;
  getAppVersion: () => Promise<string>;
  checkForUpdates: () => Promise<UpdateCheckResult>;
  downloadAndInstallUpdate: (downloadUrl: string, assetName: string) => Promise<void>;
  onUpdateProgress: (cb: (progress: UpdateProgress) => void) => () => void;
  onAlwaysOnTopChanged: (cb: (value: boolean) => void) => () => void;
  onCompactModeChanged: (cb: (value: boolean) => void) => () => void;
}

declare global {
  interface Window {
    desktopHub?: DesktopHubAPI;
  }
}

export {};
