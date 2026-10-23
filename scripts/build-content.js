// Assembles app/content = original course tree (app/courses) + branded SWF overlays (app/courses-branded).
// Originals are never modified; unchanged files are hard-linked (falling back to copy).
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = path.join(root, 'app', 'courses');
const overlay = path.join(root, 'app', 'courses-branded');
const out = path.join(root, 'app', 'content');
const JUNK = /(^thumbs\.db$|^desktop__?\.ini$|\.bak$|\.exe$|\.swd$|^flashdetect\.js$|^flashobject\.js$)/i;

function place(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try { fs.rmSync(to, { force: true }); fs.linkSync(from, to); } catch (_) { fs.copyFileSync(from, to); }
}
function walk(dir, rel, fn) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = path.join(rel, e.name);
    if (e.isDirectory()) walk(path.join(dir, e.name), r, fn);
    else fn(path.join(dir, e.name), r, e.name);
  }
}

fs.rmSync(out, { recursive: true, force: true });
let n = 0, skipped = 0, over = 0;
walk(src, '', (f, r, name) => { if (JUNK.test(name)) skipped++; else { place(f, path.join(out, r)); n++; } });
walk(overlay, '', (f, r) => {
  const to = path.join(out, r);
  fs.rmSync(to, { force: true }); // break the hard link first so the original in app/courses is never written through
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(f, to);
  over++;
});
console.log(`content built: ${n} files, ${over} branded overlays, ${skipped} junk files skipped -> ${out}`);
