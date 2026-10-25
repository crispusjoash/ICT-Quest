// Like drive-steps, but first puts the window in ICTL_MODE: "max" | "full" | "WxH" (content size).
const { sleep } = require('./lib');
const steps = require('./drive-steps');
module.exports = async (win, log) => {
  const mode = process.env.ICTL_MODE || '';
  await sleep(1500);
  if (mode === 'max') win.maximize();
  else if (mode === 'full') win.setFullScreen(true);
  else if (/^\d+x\d+$/.test(mode)) { const [w, h] = mode.split('x').map(Number); win.setContentSize(w, h); }
  await sleep(1500);
  log(`mode ${mode} content=${win.getContentSize()} zoom=${win.webContents.getZoomFactor()}`);
  return steps(win, log);
};
