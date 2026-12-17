'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('EHBSplash', {
  onStatus: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('splash:status', listener);
    return () => ipcRenderer.removeListener('splash:status', listener);
  }
});

contextBridge.exposeInMainWorld('EHBDesktop', {
  isDesktop: true,
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  checkForUpdates: () => ipcRenderer.invoke('app:check-updates'),
  installUpdate: () => ipcRenderer.invoke('app:install-update'),
  runObsSetup: () => ipcRenderer.invoke('obs:run-setup'),
  getObsStatus: () => ipcRenderer.invoke('obs:status'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  onUpdateState: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('app:update-state', listener);
    return () => ipcRenderer.removeListener('app:update-state', listener);
  }
});
