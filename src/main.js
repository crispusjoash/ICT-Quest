// ICT Quest offline player (Electron main process).
// Serves the course tree through a private ictl:// scheme so that:
//  - absolute paths inside the Flash content ("/index.swf") resolve to the course root,
//  - no file:// / webSecurity workarounds are needed,
//  - every request is logged (misses show up as asset-loading errors),
//  - any network request is blocked (the app is offline by construction).
const { app, BrowserWindow, Menu, ipcMain, protocol, screen, session } = require('electron');
const path = require('path');
const fs = require('fs');
const { withDesktopActivation } = require('./activation/activation-gate.cjs');
app.setName('ICT Quest');

const ROOT = path.resolve(__dirname, '..');
const SHELL_DIR = path.resolve(__dirname);
const RUFFLE_DIR = path.join(ROOT, 'vendor', 'ruffle');
// Dev/portable: <root>/app/content. Installed: <install dir>/content, shared by the x64 and ia32 folders
// (the exe sits in <install dir>/<arch>/).
const CONTENT_CANDIDATES = [path.join(ROOT, 'app', 'content'), path.resolve(path.dirname(process.execPath), '..', 'content')];
const CONTENT_DIR = path.resolve(process.env.ICTL_CONTENT
  || CONTENT_CANDIDATES.find((d) => fs.existsSync(path.join(d, 'index.swf'))) || CONTENT_CANDIDATES[0]);
const LOG_FILE = process.env.ICTL_LOG || path.join(app.getPath('userData'), 'ictl-run.log');
let courseWindow;
let entryLoads = 0;
let returnRestartPending = false;

// The shell lays the 1014x653 course stage out in a 1046x717 design box (title bar included) and the window's
// zoom factor scales that box to whatever size the window has, so the course always fits the screen.
const DESIGN_W = 1046, DESIGN_H = 717;
function fitZoom(win) {
  if (win.isDestroyed() || win.isMinimized()) return;
  const [w, h] = win.getContentSize();
  if (w < 100 || h < 100) return;
  // Responsive CSS measures the player; keep shell controls at native size.
  win.webContents.setZoomFactor(1);
}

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
  const work = screen.getPrimaryDisplay().workAreaSize;
  const z0 = Math.min((work.width * 0.94) / DESIGN_W, (work.height * 0.94) / DESIGN_H, 1.25);
  const win = new BrowserWindow({
    width: Math.round(DESIGN_W * z0), height: Math.round(DESIGN_H * z0),
    minWidth: 523, minHeight: 359,
    frame: false, show: false,
    title: 'ICT Quest',
    backgroundColor: '#14082B',
    icon: path.join(SHELL_DIR, 'assets', 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: false,
      backgroundThrottling: false, preload: path.join(SHELL_DIR, 'preload.js') },
  });
  win.once('ready-to-show', () => win.show());
  win.center();
  const sendMax = () => { if (!win.isDestroyed()) win.webContents.send('win:maximized', win.isMaximized() || win.isFullScreen()); };
  for (const ev of ['resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) {
    win.on(ev, () => { fitZoom(win); sendMax(); });
  }
  win.webContents.on('did-finish-load', () => { win.webContents.setVisualZoomLevelLimits(1, 1); fitZoom(win); sendMax(); });
  win.webContents.on('console-message', (_e, level, message, line, source) => {
    if (level >= 2 || /\[ictl\]/.test(message)) log(`console[${level}] ${message} (${source}:${line})`);
  });
  win.webContents.on('render-process-gone', (_e, d) => log(`RENDERER GONE ${JSON.stringify(d)}`));
  win.webContents.on('unresponsive', () => log('RENDERER UNRESPONSIVE'));
  // The course reloads /index.swf when its close button returns to the main menu. Keeping the old
  // Ruffle instance alive across that transition can leave old AVM1 events queued and crash the next
  // unit. A new shell creates a fresh player while preserving the course's own main-menu navigation.
  win.webContents.on('did-start-navigation', () => {
    entryLoads = 0;
    returnRestartPending = false;
  });
  win.loadURL('ictl://app/__shell/index.html');
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Course', submenu: [
    { label: 'Restart at main menu', accelerator: 'CmdOrCtrl+R', click: () => { log('manual restart'); win.loadURL('ictl://app/__shell/index.html'); } },
    { label: 'Full screen', accelerator: 'F11', click: () => win.setFullScreen(!win.isFullScreen()) },
    { label: 'Quit', accelerator: 'CmdOrCtrl+Q', click: () => app.quit() }] }]));
  return win;
}

ipcMain.on('win:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize());
ipcMain.on('win:toggle-maximize', (e) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w) { if (w.isFullScreen()) w.setFullScreen(false); else if (w.isMaximized()) w.unmaximize(); else w.maximize(); }
});
ipcMain.on('win:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close());
ipcMain.on('ictl:log', (_e, msg) => log(`shell ${msg}`));

app.whenReady().then(async () => {
  // Resolves one ictl:// request to { status, mime, data }; shared by both protocol APIs below.
  async function serve(requestUrl) {
    const pathname = new URL(requestUrl).pathname;
    if (courseWindow && !courseWindow.isDestroyed() && !/^\/__(shell|ruffle)\//.test(pathname)) {
      courseWindow.webContents.send('ictl:asset', pathname);
    }
    if (pathname === '/index.swf') {
      if (entryLoads++ > 0 && !returnRestartPending) {
        returnRestartPending = true;
        log('return to main menu: starting a fresh Flash player');
        setTimeout(() => {
          if (courseWindow && !courseWindow.isDestroyed()) {
            courseWindow.loadURL('ictl://app/__shell/index.html').catch((err) => log(`restart failed ${err}`));
          }
        }, 100);
      }
    }
    const file = resolveRequest(requestUrl);
    if (!file) { log(`403 ${requestUrl}`); return { status: 403, mime: 'text/plain', data: Buffer.from('forbidden') }; }
    try {
      const data = await fs.promises.readFile(file);
      log(`200 ${pathname}`);
      return { status: 200, mime: MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', data };
    } catch (err) {
      log(`404 ${pathname}`);
      return { status: 404, mime: 'text/plain', data: Buffer.from('not found') };
    }
  }
  if (typeof protocol.handle === 'function') {
    // Electron 25+
    protocol.handle('ictl', async (request) => {
      const r = await serve(request.url);
      return new Response(r.data, { status: r.status, headers: { 'content-type': r.mime, 'access-control-allow-origin': '*' } });
    });
  } else {
    // Electron 22 (the last line that runs on Windows 7/8/8.1)
    protocol.registerBufferProtocol('ictl', (request, callback) => {
      serve(request.url).then((r) => callback({ statusCode: r.status, mimeType: r.mime, data: r.data,
        headers: { 'access-control-allow-origin': '*' } }));
    });
  }

  // Offline guarantee: nothing but the private scheme (and devtools) may leave the process.
  session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
    const ok = /^(ictl|devtools|data|blob|chrome-extension):/.test(details.url);
    if (!ok) log(`BLOCKED network request ${details.url}`);
    cb({ cancel: !ok });
  });
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));

  await withDesktopActivation({ title: 'ICT Quest v1', qrPrefix: 'ICT1', variant: 'v1' }, () => {
    const win = createWindow();
    courseWindow = win;
    if (process.env.ICTL_SMOKE) setTimeout(() => app.quit(), Number(process.env.ICTL_SMOKE));
    // Test hook: ICTL_DRIVER=<module> receives (win, log) and may drive the UI, then quit the app.
    if (process.env.ICTL_DRIVER) {
      win.webContents.once('did-finish-load', () => {
        Promise.resolve(require(process.env.ICTL_DRIVER)(win, log)).catch((e) => { log(`DRIVER ERROR ${e && e.stack}`); app.exit(2); });
      });
    }
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) courseWindow = createWindow(); });
  });
}).catch(error => {
  log(`Startup failed: ${error.message}`);
  require('electron').dialog.showErrorBox('ICT Quest could not start', error.message);
  app.exit(1);
});

app.on('window-all-closed', () => app.quit());
