# ICT Quest — Explore. Learn. Practice.

Private compatibility build of the legacy Fusion Universal Flash course set. The original entry chain, lesson
screens, mind maps, animations, games, quizzes, navigation, timing and ActionScript are kept intact; the only
in-SWF changes are:

- pink/magenta UI fills, lines, gradients, text and bitmap pixels are moved to a purple hue (269°) with their
  HSL saturation/lightness preserved;
- the visible Fusion Universal logo artwork is removed (menu background area cleared to matching white, header
  logo bitmaps made transparent). The existing white preloader rectangle displays `ICT Quest`.

The wordmark appears only in the original preloader rectangle; no new menu or lesson UI is added to the Flash
stage. The motto belongs to the outer app and package. Originals in `app/courses` are read-only inputs.

## Run
```
npm run build:brand     # rebuild app\content from the untouched originals in app\courses (~10 min)
npm start               # dev run
npm run package         # portable folder: dist\ICT-Quest-win32-x64\ICT Quest.exe
```
Portable trial: copy `dist\ICT-Quest-win32-x64` anywhere and double-click `ICT Quest.exe`. Nothing is installed.
Ctrl+R (hidden Course menu, press Alt) restarts at the main menu; F11 full screen. Log: `%APPDATA%\ICT Quest\ictl-run.log`.

## Universal installer (Windows 7 SP1 - 11, 32-bit and 64-bit)
```
npm run package:universal   # dist\universal: shared content + x64 and ia32 Electron 22.3.27 trees
npm run installer           # Inno Setup -> release\ICT-Quest-Setup.exe
```
Electron 22 is the last release that runs on Windows 7/8/8.1, so the universal build uses it instead of the Electron in
`node_modules`. `package-universal.js` expects the official `electron-v22.3.27-win32-{x64,ia32}.zip` files and
`SHASUMS256.txt` in `E:\ICT-Quest\electron22` (override with `ICTL_ELECTRON22_DIR`) and refuses any zip whose SHA-256
differs. `src/main.js` serves the course through `protocol.handle` on Electron 25+ and `registerBufferProtocol` on 22.
The installer installs per user by default and puts the 32-bit or 64-bit build in place according to the Windows it runs on.
Tested here (Windows 10 x64): both the x64 and ia32 builds ran the Next/Back lesson walk-through with no errors, and the
installer compiled. Not tested: running the installer, Windows 7/8/8.1, or a real 32-bit Windows.

## Shell (window, scaling, loading, navigation)
- Frameless window with a custom ICT Quest title bar (minimize / maximize-restore / close, drag to move, double-click
  to maximize). The 1014x653 course stage sits in a 1046x717 design box; the window's zoom factor scales that box to
  any window size or screen, letterboxed on a dark backdrop.
- A branded loading cover is raised whenever a new movie is requested and dropped once asset traffic goes quiet, so
  blank white/purple frames between movies are never shown. If Ruffle panics, the shell shows the cover and starts a
  fresh player at the main menu (at most 3 times a minute).
- Navigation assist: clicks within 24px of the lesson Next/Back arrows are re-aimed at the arrow centre; PageDown /
  PageUp or Alt+Right / Alt+Left press Next / Back.

## How it works
- `src/main.js` serves the course tree over a private `ictl://` scheme (so Flash's absolute `/index.swf` resolves),
  logs every request (404 = missing asset), and cancels any non-local network request.
- `src/renderer.js` boots the **original entry** `index.swf -> mainMenu.swf -> index_<course>.swf -> <course>/main.swf`.
  The course's own ActionScript drives navigation. When it returns to `/index.swf`, the shell starts a fresh Ruffle
  player so queued AVM1 events from the previous unit cannot overflow in the next one.
- Branding pipeline (`scripts/build-brand.ps1`, originals never written):
  1. `patch-brand.py` - the original `mainMenu.swf` full-frame background JPEG: pink UI pixels -> purple, and the
     bottom-left Fusion logo region -> matching white. The heading, border and bottom-strip geometry are untouched.
  2. `brand-images.py` - Fusion logo bitmaps (matched by payload hash) are removed: transparent alpha for JPEG3,
     and a centred `ICT Quest` name in the original 196x89 white JPEG2 preloader panel. Pink pixels in remaining
     bitmaps -> purple under the original hue/saturation gate (skin/photos protected).
  3. `brand-all.py` + `swfcolor.py` - length-preserving rewrite of pink fill/gradient/line/text colour bytes to the
     same purple hue (exact shape-record parse; refuses any file whose tag stream changes).
  4. `build-content.js` - `app\content` = originals + branded overlays (hard links; junk/.exe and the unused
     pink Fusion icon skipped). Three UTF-16 lesson instructions now say purple buttons/boxes.
- `build-brand.ps1` and `build-content.js` refuse to delete generated trees unless they resolve to dedicated paths
  inside this repository, and the build stops if the original source disappears.

## Tests (scripts/run-steps.ps1 + tests/*.json; shots + logs in test_screenshots/v2)
The existing runner covers cold boots, all six menu units, IIE module mind map, lesson Next/Back, MCQ
select/submit, Hangman game (correct/wrong letters), packaged-exe boot + navigation, and checks logs for 404s and
blocked network requests.

## Known limitations
- Pink remains where a movie sets it at runtime (Color/ColorTransform, ActionScript colours/alpha), in some
  animated bitmaps, in button colour transforms, and in low-saturation pink pixels inside photos. `DefineMorphShape2`
  is not remapped.
- The Fusion logo is erased as artwork; if a course reads the old logo from an external file or AS-created shape it
  is outside this pass.
- One lesson text mentions `certificate@fusion-universal.com` (IIE module 5 section 1) - lesson content, left unchanged.
- Wrong-letter behaviour in Hangman and full-length quizzes/scoring across all 1,700 SWFs are not verified.
- Ruffle 0.7.1 crashed with a `capacity overflow` when entering Unit 1.2 after closing Unit 1.1. Restarting the
  player on return to the main menu passed the same sequence; other transitions still need user testing.
- The original Flash 9 projector (`index.exe`) on this PC shows only a blank white stage; it cannot serve as a
  reference for Hangman behaviour here. The blank is a projector/Windows rendering problem, not missing content.
- Provenance/licence: no licence or copyright file ships with the app. Private testing only; do not redistribute.
