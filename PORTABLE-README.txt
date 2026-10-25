ICT Quest - Explore. Learn. Practice.
Portable offline trial (private compatibility test build)

RUN
  Double-click "ICT Quest.exe". Nothing is installed; delete this folder to remove it.
  Works fully offline: all network requests are blocked by the app itself.

LOGS
  %APPDATA%\ICT Quest\ictl-run.log   (every file the course loads; 404 lines = missing assets)

NOTES
  - Content is the original course material with pink UI changed to purple (same saturation/lightness) and the
    Fusion Universal logo artwork removed. Lessons, quizzes, navigation and ActionScript are unchanged.
  - The existing white loading panels display ICT Quest. Returning to the main menu starts a fresh Flash player
    to prevent a Ruffle crash when entering another unit.
  - The unused original Fusion icon is omitted, and three lesson colour instructions now say purple.
  - Some pink remains where a movie sets it at runtime; see the project README for the limitation list.
  - Private testing only. Redistribution requires confirmation of rights to the course material.
