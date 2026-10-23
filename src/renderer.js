// Boots the original entry movie (index.swf -> mainMenu.swf -> index_<course>.swf -> <course>/main.swf)
// unchanged; all navigation is driven by the course's own ActionScript.
window.RufflePlayer = window.RufflePlayer || {};
window.RufflePlayer.config = {
  publicPath: '/__ruffle/',
  autoplay: 'on',
  unmuteOverlay: 'hidden',
  splashScreen: false,
  contextMenu: 'off',
  letterbox: 'on',
  scale: 'showAll',
  quality: 'high',
  warnOnUnsupportedContent: false,
  logLevel: 'warn',
  backgroundColor: '#24113D',
};

window.addEventListener('DOMContentLoaded', () => {
  const player = window.RufflePlayer.newest().createPlayer();
  document.getElementById('player-host').appendChild(player);
  window.ictlPlayer = player;
  player.load({ url: 'ictl://app/index.swf', base: 'ictl://app/', allowScriptAccess: true })
    .then(() => console.log('[ictl] index.swf loaded'))
    .catch((e) => console.error('[ictl] load failed', e));
});
