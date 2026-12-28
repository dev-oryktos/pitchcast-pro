'use strict';

const path = require('path');
const { app, BrowserWindow, Menu, Tray, shell, ipcMain, clipboard, nativeImage, dialog } = require('electron');
const { startServer, launchObs } = require('./server');

const PORT = Number(process.env.PORT) || 3000;
const APP_ID = 'com.pitchcast.pro';
let mainWindow = null;
let tray = null;
let serverHandle = null;
let quitConfirmed = false;
let shutdownPromise = null;

// Helps Linux desktop environments match the running window to the .desktop icon.
if (process.platform === 'linux') {
  app.setName('PitchCast Pro');
}
try { app.setAppUserModelId(APP_ID); } catch (_) {}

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
    if (quitConfirmed) return;
    event.preventDefault();
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'question',
      buttons: ['Close App', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
      title: 'Close PitchCast Pro?',
      message: 'Close PitchCast Pro?',
      detail: 'Closing the app will stop the local server and disconnect browser/OBS/phone sessions immediately.',
      noLink: true,
    });
    if (choice === 0) {
      quitConfirmed = true;
      app.quit();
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

function requestQuit() {
  if (quitConfirmed) { app.quit(); return; }
  const target = mainWindow || null;
  const choice = dialog.showMessageBoxSync(target, {
    type: 'question',
    buttons: ['Close App', 'Cancel'],
    defaultId: 0,
    cancelId: 1,
    title: 'Close PitchCast Pro?',
    message: 'Close PitchCast Pro?',
    detail: 'Closing the app will stop the local server and disconnect browser/OBS/phone sessions immediately.',
    noLink: true,
  });
  if (choice === 0) {
    quitConfirmed = true;
    app.quit();
  }
}

function checkForUpdatesFromMenu() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  fetch(`http://localhost:${PORT}/api/check-update?force=1`, { signal: ctrl.signal })
    .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
    .then((info) => {
      if (info.updateAvailable && info.releaseUrl) {
        const notes = String(info.releaseNotes || '').trim().slice(0, 500);
        const choice = dialog.showMessageBoxSync(mainWindow, {
          type: 'info',
          buttons: ['View Release / Download', 'Later'],
          defaultId: 0,
          cancelId: 1,
          title: 'PitchCast Pro Update Available',
          message: `Update available: v${info.latestVersion} (current v${info.currentVersion})`,
          detail: notes || 'Open the release page to download the newest build.',
        });
        if (choice === 0) shell.openExternal(info.releaseUrl);
      } else {
        dialog.showMessageBoxSync(mainWindow, {
          type: 'info',
          buttons: ['OK'],
          title: 'PitchCast Pro Updates',
          message: info.offline
            ? 'Could not check for updates (offline).'
            : `You are up to date (v${info.currentVersion}).`,
        });
      }
    })
    .catch(() => {
      dialog.showMessageBoxSync(mainWindow, {
        type: 'warning',
        buttons: ['OK'],
        title: 'PitchCast Pro Updates',
        message: 'Could not check for updates right now. Please try again later.',
      });
    })
    .finally(() => clearTimeout(timer));
}

function buildMenu() {
  const template = [
    {
      label: 'PitchCast',
      submenu: [
        { label: 'Show Director', click: showMainWindow },
        { label: 'Launch OBS Studio', click: () => launchObs() },
        { label: 'Copy OBS Browser URL', click: () => clipboard.writeText(obsUrl()) },
        { label: 'Check for Updates', click: checkForUpdatesFromMenu },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { label: 'Quit', click: requestQuit },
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
    { label: 'Quit', click: requestQuit },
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

  app.on('before-quit', (event) => {
    if (!quitConfirmed) {
      // Defensive: block unexpected quit paths and require explicit confirmation.
      event.preventDefault();
      requestQuit();
      return;
    }
    if (shutdownPromise) return;
    if (serverHandle && serverHandle.close) {
      event.preventDefault();
      shutdownPromise = Promise.resolve()
        .then(() => serverHandle.close('electron-quit'))
        .catch((err) => { console.error('[electron] Shutdown error:', err); })
        .finally(() => {
          serverHandle = null;
          app.exit(0);
        });
    }
  });

  app.on('window-all-closed', () => {
    // Do not auto-quit on window close; close is handled with confirmation.
    // Quit only happens after explicit confirmation.
  });
}
