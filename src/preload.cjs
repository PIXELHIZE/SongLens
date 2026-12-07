const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  ipcRenderer.on(channel, (_event, value) => callback(value));
}

contextBridge.exposeInMainWorld('songLens', {
  platform: process.platform,
  model: () => ipcRenderer.invoke('panel:model'),
  view: (view) => ipcRenderer.invoke('panel:view', view),
  hide: () => ipcRenderer.invoke('panel:hide'),
  dismissed: (dismissal) => ipcRenderer.invoke('panel:dismissed', dismissal),
  openOverlay: () => ipcRenderer.invoke('panel:open-overlay'),
  resize: (height) => ipcRenderer.invoke('panel:resize', height),
  start: () => ipcRenderer.invoke('recognition:start'),
  cancel: () => ipcRenderer.invoke('recognition:cancel'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  copyTrack: () => ipcRenderer.invoke('track:copy'),
  openTrack: () => ipcRenderer.invoke('track:open'),
  onState: (callback) => subscribe('recognition:state', callback),
  onPresentation: (callback) => subscribe('panel:presentation', callback),
  onSettings: (callback) => subscribe('settings:changed', callback),
});
