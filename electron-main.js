'use strict';

const path = require('path');
const { app, BrowserWindow, Menu, Tray, shell, ipcMain, clipboard, nativeImage } = require('electron');
const { startServer, launchObs } = require('./server');

const PORT = Number(process.env.PORT) || 3000;
let mainWindow = null;
let tray = null;
let serverHandle = null;
let isQuitting = false;

function obsUrl() {
  return `http://localhost:${PORT}/?obs=1`;
}

function appIconPath() {
  return path.join(__dirname, 'icon-512.png');
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: '#0b0f19',
    show: false,
    autoHideMenuBar: false,
    icon: appIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow && mainWindow.show());
  mainWindow.loadURL(`http://localhost:${PORT}/`);

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

function showMainWindow() {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function buildMenu() {
  const template = [
    {
      label: 'PitchCast',
      submenu: [
        { label: 'Show Director', click: showMainWindow },
        { label: 'Launch OBS Studio', click: () => launchObs() },
        { label: 'Copy OBS Browser URL', click: () => clipboard.writeText(obsUrl()) },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { label: 'Quit', click: () => { isQuitting = true; app.quit(); } },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
        { type: 'separator' }, { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'close' }],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  const icon = nativeImage.createFromPath(appIconPath());
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  tray.setToolTip('PitchCast Pro');
  const contextMenu = Menu.buildFromTemplate([
    { label: 'Show Director', click: showMainWindow },
    { label: 'Launch OBS Studio', click: () => launchObs() },
    { label: 'Copy OBS Browser URL', click: () => clipboard.writeText(obsUrl()) },
    { type: 'separator' },
    { label: 'Quit', click: () => { isQuitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(contextMenu);
  tray.on('click', showMainWindow);
}

function registerIpc() {
  ipcMain.handle('pitchcast:launch-obs', async (_event, options) => launchObs(options || {}));
  ipcMain.handle('pitchcast:copy-text', async (_event, text) => {
    clipboard.writeText(String(text ?? ''));
    return { ok: true };
  });
  ipcMain.handle('pitchcast:open-external', async (_event, url) => {
    const value = String(url || '');
    if (/^https?:\/\//i.test(value)) await shell.openExternal(value);
    return { ok: true };
  });
  ipcMain.handle('pitchcast:get-info', async () => ({
    isDesktop: true,
    platform: process.platform,
    port: PORT,
    obsUrl: obsUrl(),
  }));
}

async function bootstrap() {
  serverHandle = await startServer({ port: PORT, userDataDir: app.getPath('userData') });
  registerIpc();
  buildMenu();
  createWindow();
  try { createTray(); } catch (err) { console.warn('[electron] Tray unavailable:', err.message); }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(bootstrap).catch((err) => {
    console.error('[electron] Failed to start:', err);
    app.quit();
  });

  app.on('activate', () => {
    showMainWindow();
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      // Keep tray-driven app behavior simple; quit when windows are closed on Linux/Windows.
      app.quit();
    }
  });

  app.on('quit', async () => {
    if (serverHandle && serverHandle.close) {
      try { await serverHandle.close('electron-quit'); } catch (err) { console.error('[electron] Shutdown error:', err); }
    }
  });
}
