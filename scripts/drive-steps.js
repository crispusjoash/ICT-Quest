// Generic step driver. ICTL_STEPS = JSON array of {wait:ms} | {click:[x,y]} | {shot:name} | {key:"Right"} | {eval:"js"} | {note:"text"}
// Click coordinates are in Flash stage pixels (1014x653), mapped through Ruffle's letterboxing.
const { sleep, shot, click, stageInfo, app } = require('./lib');
module.exports = async (win, log) => {
  const steps = JSON.parse(require('fs').readFileSync(process.env.ICTL_STEPS, 'utf8'));
  for (const s of steps) {
    if (s.wait) await sleep(s.wait);
    else if (s.click) { const p = await click(win, s.click[0], s.click[1]); log(`click stage(${s.click}) -> window(${p.x},${p.y})`); }
    else if (s.shot) log('shot ' + await shot(win, s.shot));
    else if (s.key) { win.webContents.sendInputEvent({ type: 'keyDown', keyCode: s.key }); await sleep(60); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: s.key }); log('key ' + s.key); }
    else if (s.eval) log('eval => ' + JSON.stringify(await win.webContents.executeJavaScript(s.eval)));
    else if (s.note) log('NOTE ' + s.note);
  }
  log('stage ' + JSON.stringify(await stageInfo(win)));
  log('STEPS DONE');
  app.quit();
};
