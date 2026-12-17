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

// Window zoom (fit-to-screen) changes devicePixelRatio but not the player's CSS size, and Ruffle only refreshes its
// render scale and mouse mapping when its canvas CSS size changes. After any zoom change, nudge the size by 1px
// for a moment so Ruffle re-measures; otherwise clicks land in the wrong place when the window is resized.
let nudgeTimer = null, lastDpr = 0;
function nudgePlayer() {
  const p = window.ictlPlayer;
  if (!p) return;
  const bounds = p.getBoundingClientRect();
  p.style.width = Math.max(1, bounds.width - 1) + 'px';
  p.style.height = Math.max(1, bounds.height - 1) + 'px';
  setTimeout(() => { p.style.width = ''; p.style.height = ''; }, 120);
}
function scheduleNudge() {
  clearTimeout(nudgeTimer);
  nudgeTimer = setTimeout(() => { lastDpr = window.devicePixelRatio; nudgePlayer(); }, 150);
}
window.addEventListener('resize', scheduleNudge);
setInterval(() => { if (window.ictlPlayer && window.devicePixelRatio !== lastDpr) scheduleNudge(); }, 500);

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
    const scale = Math.min(r.width / 1014, r.height / 653);
    return { x:r.left+(r.width-1014*scale)/2, y:r.top+(r.height-653*scale)/2, scale };
  };
  const canvas = () => window.ictlPlayer && window.ictlPlayer.shadowRoot && window.ictlPlayer.shadowRoot.querySelector('canvas');
  // For script-dispatched events Chromium computes offsetX/Y as clientX / scale - canvasLeft, i.e. it treats clientX
  // as already scaled by the page zoom / display scale, and Ruffle reads offsetX/Y. Solve the scale from a probe event
  // (offset = X / scale - left) and pre-multiply, so the offset equals the intended CSS position within the canvas.
  const rawEvent = (type, x, y, extra) => new PointerEvent(type, Object.assign({ bubbles: true, cancelable: true,
    composed: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, clientX: x, clientY: y, button: 0 }, extra));
  const calibrate = () => {
    const c = canvas();
    if (!c) return { kx: 1, ky: 1 };
    const r = c.getBoundingClientRect();
    const X = 1000, Y = 700;
    let got = null;
    const probe = (e) => { got = { x: e.offsetX, y: e.offsetY }; };
    c.addEventListener('pointermove', probe, true);
    c.dispatchEvent(rawEvent('pointermove', X, Y, { buttons: 0 }));
    c.removeEventListener('pointermove', probe, true);
    if (!got) return { kx: 1, ky: 1 };
    const kx = X / (got.x + r.left), ky = Y / (got.y + r.top);
    return { kx: isFinite(kx) && kx > 0.2 && kx < 5 ? kx : 1, ky: isFinite(ky) && ky > 0.2 && ky < 5 ? ky : 1 };
  };
  const fire = (type, cx, cy, extra) => {
    const c = canvas();
    if (!c) return;
    const k = calibrate();
    c.dispatchEvent(rawEvent(type, cx * k.kx, cy * k.ky, extra));
  };
  const centre = (t) => { const o = stageOrigin(); return { x: o.x + t.x * o.scale, y: o.y + t.y * o.scale }; };
  const hit = (ev) => {
    const o = stageOrigin();
    return TARGETS.find((t) => Math.abs(ev.clientX - (o.x + t.x*o.scale)) <= Math.max(12,t.rx*o.scale) && Math.abs(ev.clientY - (o.y + t.y*o.scale)) <= Math.max(12,t.ry*o.scale));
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
    const c0 = centre(t);
    if (Math.abs(ev.clientX - c0.x) <= 8 && Math.abs(ev.clientY - c0.y) <= 8) return; // on the arrow: Flash handles it natively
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
