const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const SHOTS = process.env.ICTL_SHOTS || path.join(__dirname, '..', 'test_screenshots', 'v2');
fs.mkdirSync(SHOTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(win, name) {
  let img;
  for (let i = 0; ; i++) { // capture fails transiently while the window is occluded/minimised
    try { win.show(); img = await win.capturePage(); break; } catch (e) { if (i >= 5) throw e; await sleep(1000); }
  }
  const file = path.join(SHOTS, name + '.png');
  fs.writeFileSync(file, img.toPNG());
  return file;
}

// Map stage coordinates (Flash pixels) to window coordinates. The course movies set Stage.scaleMode=noScale,
// so Ruffle draws them at 1:1 centred in the window (verified: stage spans 1014px of the 1084px client area).
async function stageToWindow(win, sx, sy) {
  const r = await win.webContents.executeJavaScript(`(() => { const b = window.ictlPlayer.getBoundingClientRect(); return { x: b.left, y: b.top }; })()`);
  const z = win.webContents.getZoomFactor();
  return { x: Math.round((r.x + sx) * z), y: Math.round((r.y + sy) * z) };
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
