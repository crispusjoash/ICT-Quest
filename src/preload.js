// Narrow bridge: window controls and asset-activity events only; the shell has no Node access.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ictl', {
  minimize: () => ipcRenderer.send('win:minimize'),
  toggleMaximize: () => ipcRenderer.send('win:toggle-maximize'),
  close: () => ipcRenderer.send('win:close'),
  onMaximized: (cb) => ipcRenderer.on('win:maximized', (_e, v) => cb(!!v)),
  onAsset: (cb) => ipcRenderer.on('ictl:asset', (_e, p) => cb(String(p))),
  log: (msg) => ipcRenderer.send('ictl:log', String(msg)),
});
