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

// --- loading cover -------------------------------------------------------------------------------
// Ruffle shows a blank stage while a movie is fetched/parsed. The cover (branded, same size as the stage) is
// raised when a new movie is requested and dropped once asset traffic has been quiet for a moment.
const cover = () => document.getElementById('cover');
const coverMsg = (t) => { const m = document.getElementById('cover-msg'); if (m) m.textContent = t; };
const HEAVY = /(^\/(index|mainMenu|index_[A-Za-z]+)\.swf$)|(\/(main|menu|m\d+)\.swf$)/i;
const LIGHT_SKIP = /\/Assets\/|\/(help|glossary|preferences)\.swf$/i;
let quietTimer = null, maxTimer = null, shownAt = Date.now();
function showCover(msg) {
  coverMsg(msg || 'Loading…');
  cover().classList.remove('off');
  shownAt = Date.now();
  clearTimeout(maxTimer);
  maxTimer = setTimeout(hideCover, 20000);
}
function hideCover() {
  clearTimeout(quietTimer); clearTimeout(maxTimer);
  cover().classList.add('off');
}
function armQuiet(ms) {
  clearTimeout(quietTimer);
  const wait = Math.max(ms, 600 - (Date.now() - shownAt));
  quietTimer = setTimeout(hideCover, wait);
}
if (window.ictl) {
  window.ictl.onAsset((p) => {
    const heavy = HEAVY.test(p);
    if (/\.swf$/i.test(p) && !LIGHT_SKIP.test(p)) {
      if (cover().classList.contains('off')) showCover(heavy ? 'Loading your lesson…' : 'One moment…');
      armQuiet(heavy ? 1800 : 500);
    } else if (!cover().classList.contains('off')) {
      armQuiet(heavy ? 1800 : 500);
    }
  });
  window.ictl.onMaximized((m) => document.body.classList.toggle('maximized', m));
  document.getElementById('btn-min').onclick = () => window.ictl.minimize();
  document.getElementById('btn-max').onclick = () => window.ictl.toggleMaximize();
  document.getElementById('btn-close').onclick = () => window.ictl.close();
}

// --- player + crash recovery ---------------------------------------------------------------------
// If Ruffle panics, bring up the cover and start a fresh player at the main menu instead of leaving a dead stage.
const recoveries = [];
function recover(reason) {
  const now = Date.now();
  while (recoveries.length && now - recoveries[0] > 60000) recoveries.shift();
  if (recoveries.length >= 3) { coverMsg('Something went wrong. Press Ctrl+R to restart.'); return; }
  recoveries.push(now);
  if (window.ictl) window.ictl.log('recovering: ' + reason);
  showCover('Recovering…');
  setTimeout(() => location.reload(), 350);
}
setInterval(() => {
  const p = window.ictlPlayer;
  if (p && p.shadowRoot && p.shadowRoot.getElementById('panic')) recover('ruffle panic');
}, 1000);
window.addEventListener('error', (e) => { if (/capacity overflow|unreachable|RuntimeError/i.test(String(e.message))) recover(e.message); });

window.addEventListener('DOMContentLoaded', () => {
  const player = window.RufflePlayer.newest().createPlayer();
  document.getElementById('player-host').appendChild(player);
  window.ictlPlayer = player;
  armQuiet(25000); // fallback if no movie traffic ever arrives
  player.load({ url: 'ictl://app/index.swf', base: 'ictl://app/', allowScriptAccess: true })
    .then(() => console.log('[ictl] index.swf loaded'))
    .catch((e) => { console.error('[ictl] load failed', e); recover('load failed'); });
});

// Navigation assist. The lesson Next/Back arrows are thin vector glyphs, so a click that lands in the gap
// between strokes (or just beside the arrow) does nothing under Ruffle. Clicks in a forgiving box around each
// arrow are re-aimed at the arrow centre; PageDown/PageUp and Alt+Right/Left press Next/Back from the keyboard.
(function navAssist() {
  const TARGETS = [
    { name: 'next', x: 962, y: 620, rx: 24, ry: 24, keys: ['PageDown'], altKey: 'ArrowRight' },
    { name: 'back', x: 909, y: 620, rx: 24, ry: 24, keys: ['PageUp'], altKey: 'ArrowLeft' },
  ];
  window.__ictlAssist = true;
  const stageOrigin = () => {
    const r = window.ictlPlayer.getBoundingClientRect(); // the player element is exactly the 1014x653 stage
    return { x: r.left, y: r.top };
  };
  const canvas = () => window.ictlPlayer && window.ictlPlayer.shadowRoot && window.ictlPlayer.shadowRoot.querySelector('canvas');
  // Chromium divides offsetX/Y of script-dispatched events by the page zoom a second time, and Ruffle reads
  // offsetX/Y, so synthetic coordinates are pre-multiplied by the zoom to land on the intended stage pixel.
  const fire = (type, cx, cy, extra) => {
    const c = canvas();
    if (!c) return;
    const z = (window.outerWidth / window.innerWidth) || 1;
    const o = stageOrigin();
    c.dispatchEvent(new PointerEvent(type, Object.assign({ bubbles: true, cancelable: true, composed: true, pointerId: 1,
      pointerType: 'mouse', isPrimary: true, clientX: o.x + (cx - o.x) * z, clientY: o.y + (cy - o.y) * z, button: 0 }, extra)));
  };
  const centre = (t) => { const o = stageOrigin(); return { x: o.x + t.x, y: o.y + t.y }; };
  const hit = (ev) => {
    const o = stageOrigin();
    return TARGETS.find((t) => Math.abs(ev.clientX - (o.x + t.x)) <= t.rx && Math.abs(ev.clientY - (o.y + t.y)) <= t.ry);
  };
  const press = (t) => {
    const c = centre(t);
    fire('pointermove', c.x, c.y, { buttons: 0 });
    fire('pointerdown', c.x, c.y, { buttons: 1 });
    setTimeout(() => fire('pointerup', c.x, c.y, { buttons: 0 }), 60);
  };
  let rerouted = null;
  const host = () => document.getElementById('player-host');
  window.addEventListener('pointerdown', (ev) => {
    if (!window.__ictlAssist || !ev.isTrusted || ev.button !== 0 || !host().contains(ev.target)) return;
    const t = hit(ev);
    if (!t) return;
    ev.stopImmediatePropagation(); ev.preventDefault();
    rerouted = t;
    const c = centre(t);
    fire('pointermove', c.x, c.y, { buttons: 0 });
    fire('pointerdown', c.x, c.y, { buttons: 1 });
  }, true);
  window.addEventListener('pointerup', (ev) => {
    if (!rerouted || !ev.isTrusted) return;
    const c = centre(rerouted);
    rerouted = null;
    ev.stopImmediatePropagation(); ev.preventDefault();
    fire('pointerup', c.x, c.y, { buttons: 0 });
  }, true);
  window.addEventListener('keydown', (ev) => {
    if (!window.__ictlAssist || !ev.isTrusted || ev.repeat) return;
    const t = TARGETS.find((k) => k.keys.includes(ev.key) || (ev.altKey && ev.key === k.altKey));
    if (!t) return;
    ev.stopImmediatePropagation(); ev.preventDefault();
    press(t);
  }, true);
})();
