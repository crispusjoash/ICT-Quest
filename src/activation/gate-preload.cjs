const { contextBridge, ipcRenderer } = require('electron');

if (process.isMainFrame) {
  contextBridge.exposeInMainWorld('jssDesktop', {
    status: () => ipcRenderer.invoke('jss:activation-status'),
    activate: code => ipcRenderer.invoke('jss:activate', code),
    copyDevice: () => ipcRenderer.invoke('jss:copy-device'),
    continueCourse: () => ipcRenderer.invoke('jss:continue-course'),
    window: action => ipcRenderer.invoke('jss:window', action),
    onMaximized: listener => ipcRenderer.on('jss:maximized', (_event, value) => listener(value)),
  });
}
