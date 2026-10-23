// Boot test: index.swf -> mainMenu.swf must reach the menu. Takes screenshots at 3s and 12s.
const { sleep, shot, stageInfo, app } = require('./lib');
module.exports = async (win, log) => {
  const tag = process.env.ICTL_TAG || 'boot';
  await sleep(3000);  log('shot ' + await shot(win, tag + '_3s'));
  await sleep(9000);  log('shot ' + await shot(win, tag + '_12s'));
  log('stage ' + JSON.stringify(await stageInfo(win)));
  app.quit();
};
