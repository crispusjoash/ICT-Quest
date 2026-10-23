# ICT Learning - offline rebrand trial v2

Private compatibility build of the legacy Flash course set, re-coloured to ICT Learning
(deep purple `#24113D`, amber `#E8A42B`, cream `#FFF4DE`, no motto, no Fusion logo bitmaps).
Lessons, quiz questions, ActionScript and navigation are the originals. Copy of the v1 trial; v1 and `E:\FusionICT` were not modified.

## Run
```
npm run build:brand     # rebuild app\content from the untouched originals in app\courses (~10 min)
npm start               # dev run
npm run package         # portable folder: dist\ICT-Learning-win32-x64\ICT Learning.exe
```
Portable trial: copy `dist\ICT-Learning-win32-x64` anywhere and double-click `ICT Learning.exe`. Nothing is installed.
Ctrl+R (hidden Course menu, press Alt) restarts at the main menu; F11 full screen. Log: `%APPDATA%\ict-learning\ictl-run.log`.

## How it works
- `src/main.js` serves the course tree over a private `ictl://` scheme (so Flash's absolute `/index.swf` resolves),
  logs every request (404 = missing asset), and cancels any non-local network request.
- `src/renderer.js` boots the **original entry** `index.swf -> mainMenu.swf -> index_<course>.swf -> <course>/main.swf`.
  No overlays, no screen switcher: the course's own ActionScript drives everything.
- Branding pipeline (`scripts/build-brand.ps1`, originals never written):
  1. `patch-brand.py` - menu background bitmap (header strip + baked Fusion mark) in `mainMenu.swf`.
  2. `brand-images.py` - Fusion logo bitmaps (matched by hash) replaced by ICT Learning wordmarks; pink pixels in bitmaps re-tinted amber.
  3. `brand-all.py` + `swfcolor.py` - length-preserving rewrite of pink fill/gradient/line/text colour bytes (exact shape-record parse; refuses any file whose tag stream changes).
  4. `build-content.js` - `app\content` = originals + branded overlays (hard links; junk/.exe skipped).

## Tests (scripts/run-steps.ps1 + tests/*.json; shots + logs in test_screenshots/v2)
See the report in the session for results; summary of what is covered: 5x cold boot, all six menu units, IIE module mind-map,
lesson Next/Back, MCQ select/submit, Hangman game (correct letters), packaged exe boot + navigation, zero 404 / blocked-network lines.

## Known limitations
- Pink remains in some animated bitmaps (e.g. red badge art in lesson frames), Color-object/ColorTransform effects set at runtime, and any pink baked into larger photos/backgrounds with low saturation.
- `DefineMorphShape2`, button colour transforms and AS-set colours are not remapped.
- One lesson text mentions `certificate@fusion-universal.com` (IIE module 5 section 1) - lesson content, left unchanged.
- Wrong-letter behaviour in Hangman and full-length quizzes/scoring across all 1,700 SWFs are not verified.
- Original blank-screen: reproduced once (1 of ~10 identical click sequences) on branded content, not reproduced in 4 branded + 4 original reruns; cause not proven.`r`n- Original Flash 9 projector (`index.exe`) on this PC shows only a blank white stage in 5 launches (default, `index.swf`, `mainMenu.swf`, maximized, and from `E:`; E: file count unchanged). It cannot serve as a reference for Hangman behaviour here; the blank is a projector/Windows rendering problem, not missing content. Screenshots in `test_screenshots/flash` show the desktop and are git-ignored.
- Provenance/licence: no licence or copyright file ships with the app. Private testing only; do not redistribute (see report).
