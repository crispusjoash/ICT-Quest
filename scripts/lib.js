const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const SHOTS = process.env.ICTL_SHOTS || path.join(__dirname, '..', 'test_screenshots', 'v2');
fs.mkdirSync(SHOTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(win, name) {
  const img = await win.capturePage();
  const file = path.join(SHOTS, name + '.png');
  fs.writeFileSync(file, img.toPNG());
  return file;
}

// Map stage coordinates (Flash pixels) to window coordinates. The course movies set Stage.scaleMode=noScale,
// so Ruffle draws them at 1:1 centred in the window (verified: stage spans 1014px of the 1084px client area).
async function stageToWindow(win, sx, sy) {
  const m = await win.webContents.executeJavaScript(`(() => {
    const p = window.ictlPlayer; const md = p && p.metadata;
    return { w: innerWidth, h: innerHeight, sw: (md && md.width) || 1014, sh: (md && md.height) || 653 };
  })()`);
  const scale = 1;
  return { x: Math.round((m.w - m.sw * scale) / 2 + sx * scale), y: Math.round((m.h - m.sh * scale) / 2 + sy * scale) };
}

async function click(win, sx, sy) {
  const p = await stageToWindow(win, sx, sy);
  win.webContents.sendInputEvent({ type: 'mouseMove', x: p.x, y: p.y });
  await sleep(120);
  win.webContents.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
  await sleep(90);
  win.webContents.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 });
  return p;
}

async function stageInfo(win) {
  return win.webContents.executeJavaScript(`(() => { const p = window.ictlPlayer; const md = p && p.metadata; return md ? { w: md.width, h: md.height, swf: md.swfVersion } : null; })()`);
}

module.exports = { sleep, shot, click, stageToWindow, stageInfo, app };
