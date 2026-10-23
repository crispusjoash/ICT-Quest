// ICT Learning offline player (Electron main process).
// Serves the course tree through a private ictl:// scheme so that:
//  - absolute paths inside the Flash content ("/index.swf") resolve to the course root,
//  - no file:// / webSecurity workarounds are needed,
//  - every request is logged (misses show up as asset-loading errors),
//  - any network request is blocked (the app is offline by construction).
const { app, BrowserWindow, Menu, protocol, session } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const SHELL_DIR = path.resolve(__dirname);
const RUFFLE_DIR = path.join(ROOT, 'vendor', 'ruffle');
const CONTENT_DIR = path.resolve(process.env.ICTL_CONTENT || path.join(ROOT, 'app', 'content'));
const LOG_FILE = process.env.ICTL_LOG || path.join(app.getPath('userData'), 'ictl-run.log');

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.swf': 'application/x-shockwave-flash', '.xml': 'text/xml',
  '.mp3': 'audio/mpeg', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.gif': 'image/gif', '.flv': 'video/x-flv', '.txt': 'text/plain', '.map': 'application/json',
};

protocol.registerSchemesAsPrivileged([
  { scheme: 'ictl', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

function log(line) {
  const msg = `${new Date().toISOString()} ${line}`;
  console.log(msg);
  try { fs.appendFileSync(LOG_FILE, msg + '\n'); } catch (_) { /* log is best-effort */ }
}

function resolveRequest(urlStr) {
  const u = new URL(urlStr);
  let p = decodeURIComponent(u.pathname);
  let base = CONTENT_DIR;
  if (p.startsWith('/__shell/')) { base = SHELL_DIR; p = p.slice('/__shell'.length); }
  else if (p.startsWith('/__ruffle/')) { base = RUFFLE_DIR; p = p.slice('/__ruffle'.length); }
  const full = path.normalize(path.join(base, p));
  if (!full.startsWith(path.resolve(base) + path.sep)) return null; // path traversal guard
  return full;
}

function createWindow() {
  const win = new BrowserWindow({
    useContentSize: true,
    width: 1100, height: 720, minWidth: 1014, minHeight: 653, // content is drawn 1:1 (Stage.noScale), so never go below its size
    title: 'ICT Learning',
    backgroundColor: '#24113D',
    autoHideMenuBar: true,
    icon: path.join(SHELL_DIR, 'assets', 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: false,
      preload: path.join(SHELL_DIR, 'preload.js') },
  });
  win.webContents.on('console-message', (_e, level, message, line, source) => {
    if (level >= 2 || /\[ictl\]/.test(message)) log(`console[${level}] ${message} (${source}:${line})`);
  });
  win.webContents.on('render-process-gone', (_e, d) => log(`RENDERER GONE ${JSON.stringify(d)}`));
  win.webContents.on('unresponsive', () => log('RENDERER UNRESPONSIVE'));
  win.loadURL('ictl://app/__shell/index.html');
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Course', submenu: [
    { label: 'Restart at main menu', accelerator: 'CmdOrCtrl+R', click: () => { log('manual restart'); win.loadURL('ictl://app/__shell/index.html'); } },
    { label: 'Full screen', accelerator: 'F11', click: () => win.setFullScreen(!win.isFullScreen()) },
    { label: 'Quit', accelerator: 'CmdOrCtrl+Q', click: () => app.quit() }] }]));
  return win;
}

app.whenReady().then(() => {
  protocol.handle('ictl', async (request) => {
    const file = resolveRequest(request.url);
    if (!file) { log(`403 ${request.url}`); return new Response('forbidden', { status: 403 }); }
    try {
      const data = await fs.promises.readFile(file);
      log(`200 ${new URL(request.url).pathname}`);
      return new Response(data, { headers: {
        'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'access-control-allow-origin': '*' } });
    } catch (err) {
      log(`404 ${new URL(request.url).pathname}`);
      return new Response('not found', { status: 404 });
    }
  });

  // Offline guarantee: nothing but the private scheme (and devtools) may leave the process.
  session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
    const ok = /^(ictl|devtools|data|blob|chrome-extension):/.test(details.url);
    if (!ok) log(`BLOCKED network request ${details.url}`);
    cb({ cancel: !ok });
  });
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));

  const win = createWindow();
  if (process.env.ICTL_SMOKE) setTimeout(() => app.quit(), Number(process.env.ICTL_SMOKE));
  // Test hook: ICTL_DRIVER=<module> receives (win, log) and may drive the UI, then quit the app.
  if (process.env.ICTL_DRIVER) {
    win.webContents.once('did-finish-load', () => {
      Promise.resolve(require(process.env.ICTL_DRIVER)(win, log)).catch((e) => { log(`DRIVER ERROR ${e && e.stack}`); app.exit(2); });
    });
  }
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
