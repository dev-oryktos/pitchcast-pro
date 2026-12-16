'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pitchcastDesktop', {
  isDesktop: true,
  platform: process.platform,
  launchObs: (options) => ipcRenderer.invoke('pitchcast:launch-obs', options || {}),
  copyText: (text) => ipcRenderer.invoke('pitchcast:copy-text', text),
  openExternal: (url) => ipcRenderer.invoke('pitchcast:open-external', url),
  getInfo: () => ipcRenderer.invoke('pitchcast:get-info'),
});
