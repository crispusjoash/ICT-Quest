const { app, BrowserWindow, clipboard, ipcMain, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { createStore, windowsDeviceCode } = require('./license.cjs');

const partition = 'ictquest-activation';

async function withDesktopActivation({ title, qrPrefix, variant }, openCourse) {
  if (!app.isPackaged && process.env.ICTQ_ACTIVATION_TEST !== '1') return openCourse();
  const key = fs.readFileSync(path.join(__dirname, 'manual-verifier.bin'));
  if (key.length !== 32) throw new Error('The activation verifier is missing or damaged.');
  const folder = process.env.ICTQ_ACTIVATION_TEST === '1' && process.env.ICTQ_ACTIVATION_PROFILE
    ? process.env.ICTQ_ACTIVATION_PROFILE : app.getPath('appData');
  const sharedRoot = process.env.ICTQ_ACTIVATION_TEST === '1' && process.env.ICTQ_ACTIVATION_SHARED
    ? process.env.ICTQ_ACTIVATION_SHARED : process.env.ProgramData;
  const directory = ['ICTQuest', variant, 'Activation'];
  const store = createStore(path.join(folder, ...directory), windowsDeviceCode(), null, {
    manualKey: key, sharedDirectory: sharedRoot && path.join(sharedRoot, ...directory),
  });
  if (store.status().active) return openCourse();

  const scope = session.fromPartition(partition);
  scope.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_, finish) => finish({ cancel: true }));
  scope.setPermissionRequestHandler((_, _permission, finish) => finish(false));
  const win = new BrowserWindow({
    width: 780, height: 660, minWidth: 500, minHeight: 430,
    title, frame: false, show: false, backgroundColor: '#24113d',
    webPreferences: { partition, contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'gate-preload.cjs') },
  });
  const channels = [];
  const handle = (channel, run) => {
    channels.push(channel);
    ipcMain.handle(channel, (event, input) => {
      if (win.isDestroyed() || event.sender !== win.webContents || !event.senderFrame || event.senderFrame.parent) {
        throw new Error('Activation command rejected.');
      }
      return run(input);
    });
  };
  let starting = false;
  handle('jss:activation-status', () => ({ ...store.status(), qrPrefix }));
  handle('jss:activate', code => store.activate(code));
  handle('jss:copy-device', () => clipboard.writeText(store.status().device));
  handle('jss:continue-course', async () => {
    if (starting || !store.status().active) return;
    starting = true;
    try { await openCourse(); win.close(); }
    catch (error) { starting = false; throw error; }
  });
  handle('jss:window', action => {
    if (action === 'minimize') win.minimize();
    if (action === 'maximize') {
      if (win.isMaximized()) win.unmaximize();
      else win.maximize();
    }
    if (action === 'close') win.close();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.on('maximize', () => win.webContents.send('jss:maximized', true));
  win.on('unmaximize', () => win.webContents.send('jss:maximized', false));
  win.once('ready-to-show', () => win.show());
  win.once('closed', () => { for (const channel of channels) ipcMain.removeHandler(channel); });
  return win.loadFile(path.join(__dirname, 'desktop', 'index.html'));
}

module.exports = { withDesktopActivation, activationPartition: partition };
