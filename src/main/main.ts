import { app, BrowserWindow, clipboard, globalShortcut } from 'electron';
import path from 'node:path';
import { shouldIgnoreHotkeyCapture } from './clipboardCapture';
import { registerIpcHandlers } from './ipc';
import { SidecarStoreService } from './sidecarStore';

let mainWindow: BrowserWindow | null = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 840,
    minHeight: 700,
    title: 'Sidecar',
    backgroundColor: '#0b1115',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    const appPath = app.getAppPath();
    const indexPath = path.join(appPath, 'dist-renderer', 'index.html');
    mainWindow.loadFile(indexPath);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  const service = new SidecarStoreService();
  registerIpcHandlers(service);
  createWindow();

  globalShortcut.register('CommandOrControl+Shift+C', () => {
    const focusedWindow = BrowserWindow.getFocusedWindow();
    const isSidecarFocused = Boolean(focusedWindow && focusedWindow === mainWindow);
    if (shouldIgnoreHotkeyCapture(isSidecarFocused, service.isTypingInSidecarInput())) {
      return;
    }

    const text = clipboard.readText();
    if (!text.trim()) {
      mainWindow?.webContents.send('clipboard-captured', { error: 'Clipboard is empty or not text' });
      return;
    }

    const result = service.captureClipboardToActivePack(text);
    mainWindow?.webContents.send('clipboard-captured', result);
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
