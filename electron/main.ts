import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  shell,
  Tray,
} from 'electron';
import {
  toggleCompactState,
  type WindowState,
} from './windowState';
import { checkLatestGithubRelease, downloadAndLaunchInstaller } from './updater';

// Prevent server/index.ts from auto-starting when bundled into CJS main process
process.env.SKILLS_SOLAR_NO_AUTOSTART = '1';

type RunningServerHandle = {
  port: number;
  close: () => Promise<void>;
};

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let runningServer: RunningServerHandle | null = null;
let isQuitting = false;
let windowState: WindowState = {
  isCompact: false,
  previousBounds: null,
};

function getAppAssetPath(...segments: string[]): string {
  return path.join(app.getAppPath(), ...segments);
}

function showAndFocusWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  if (!mainWindow.isVisible()) {
    mainWindow.show();
  }
  mainWindow.focus();
}

function updateTrayMenu(): void {
  if (!tray) return;
  const alwaysOnTop =
    mainWindow && !mainWindow.isDestroyed() ? mainWindow.isAlwaysOnTop() : false;

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Abrir / Focar',
      click: () => {
        showAndFocusWindow();
      },
    },
    {
      label: 'Sempre no Topo',
      type: 'checkbox',
      checked: alwaysOnTop,
      click: (menuItem) => {
        setAlwaysOnTop(menuItem.checked);
      },
    },
    {
      label: 'Modo Mini-Hub',
      type: 'checkbox',
      checked: windowState.isCompact,
      click: () => {
        toggleCompactMode();
      },
    },
    { type: 'separator' },
    {
      label: 'Sair',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
}

function setAlwaysOnTop(value: boolean): boolean {
  const next = Boolean(value);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(next);
    mainWindow.webContents.send('desktop:always-on-top-changed', next);
  }
  updateTrayMenu();
  return next;
}

function toggleCompactMode(): boolean {
  if (!mainWindow || mainWindow.isDestroyed()) return windowState.isCompact;

  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  }

  const currentBounds = mainWindow.getBounds();
  const display = screen.getDisplayMatching(currentBounds);
  const { nextState, bounds } = toggleCompactState(
    windowState,
    currentBounds,
    display.workArea
  );

  windowState = nextState;
  mainWindow.setBounds(bounds, true);
  showAndFocusWindow();
  mainWindow.webContents.send('desktop:compact-mode-changed', windowState.isCompact);
  updateTrayMenu();

  return windowState.isCompact;
}

function registerIpcHandlers(): void {
  ipcMain.handle('desktop:get-always-on-top', () => {
    return mainWindow && !mainWindow.isDestroyed()
      ? mainWindow.isAlwaysOnTop()
      : false;
  });

  ipcMain.handle('desktop:set-always-on-top', (_event, value: boolean) => {
    return setAlwaysOnTop(value);
  });

  ipcMain.handle('desktop:toggle-compact', () => {
    return toggleCompactMode();
  });

  ipcMain.handle('desktop:minimize-to-tray', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.hide();
    }
  });

  ipcMain.handle('desktop:pick-folder', async () => {
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, {
          properties: ['openDirectory'],
          title: 'Selecionar pasta de skills',
        })
      : await dialog.showOpenDialog({
          properties: ['openDirectory'],
          title: 'Selecionar pasta de skills',
        });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
  });

  ipcMain.handle('desktop:reveal-in-explorer', (_event, filePath: string) => {
    if (typeof filePath === 'string' && filePath.trim().length > 0) {
      shell.showItemInFolder(path.normalize(filePath));
    }
  });

  ipcMain.handle('desktop:get-app-version', () => {
    return app.getVersion();
  });

  ipcMain.handle('desktop:check-updates', async () => {
    return checkLatestGithubRelease(app.getVersion());
  });

  ipcMain.handle(
    'desktop:install-update',
    async (_event, downloadUrl: string, assetName: string) => {
      if (typeof downloadUrl !== 'string' || !downloadUrl.startsWith('https://')) {
        throw new Error('URL de atualização inválida.');
      }
      await downloadAndLaunchInstaller(
        downloadUrl,
        typeof assetName === 'string' ? assetName : 'Skills.Solar.Hub.Setup.exe',
        (progress) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('desktop:update-progress', progress);
          }
        },
        () => {
          isQuitting = true;
          app.quit();
        }
      );
    }
  );
}

function createTray(iconPath: string): void {
  const image = nativeImage.createFromPath(iconPath);
  tray = new Tray(image);
  tray.setToolTip('Skills Solar Hub');
  tray.on('click', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide();
    } else {
      showAndFocusWindow();
    }
  });
  tray.on('double-click', () => {
    showAndFocusWindow();
  });
  updateTrayMenu();
}

async function createMainWindow(port: number, iconPath: string): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 420,
    minHeight: 420,
    backgroundColor: '#141318',
    show: false,
    title: 'Skills Solar Hub',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#19171F',
      symbolColor: '#F6FFEA',
      height: 48,
    },
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}`);
}

const singleInstanceLock = app.requestSingleInstanceLock();

if (!singleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showAndFocusWindow();
  });

  app.whenReady().then(async () => {
    try {
      const { startServer } = await import('../server/index.js');
      const staticDir = getAppAssetPath('dist');
      const iconPath = getAppAssetPath('build', 'icon.png');

      runningServer = await startServer({
        port: 3001,
        staticDir,
        enableWatchers: true,
      });

      registerIpcHandlers();
      createTray(iconPath);
      await createMainWindow(runningServer.port, iconPath);
    } catch (error) {
      console.error('[electron] Falha ao iniciar Skills Solar Hub:', error);
      isQuitting = true;
      app.quit();
    }
  });

  app.on('before-quit', (event) => {
    if (isQuitting && !runningServer && !tray) return;
    isQuitting = true;

    if (tray) {
      tray.destroy();
      tray = null;
    }

    if (runningServer) {
      event.preventDefault();
      const handle = runningServer;
      runningServer = null;
      handle
        .close()
        .catch(() => {})
        .finally(() => {
          app.quit();
        });
    }
  });

  app.on('window-all-closed', () => {
    // Keep alive in system tray until user selects "Sair"
  });
}
