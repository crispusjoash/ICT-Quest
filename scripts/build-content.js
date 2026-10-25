// Assembles app/content = original course tree (app/courses) + branded SWF overlays (app/courses-branded).
// Originals are never modified; unchanged files are hard-linked (falling back to copy).
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = path.join(root, 'app', 'courses');
const overlay = path.join(root, 'app', 'courses-branded');
const out = path.join(root, 'app', 'content');
const JUNK = /(^thumbs\.db$|^desktop__?\.ini$|^IT Curriculum\.ico$|\.bak$|\.exe$|\.swd$|^flashdetect\.js$|^flashobject\.js$)/i;
const COLOR_INSTRUCTIONS = new Map([
  ['UNIT_1.5/xml/en/m4.xml', ['Click the pink buttons to find out more', 'Click the purple buttons to find out more']],
  ['UNIT_1.5/xml/en/m2.xml', ['Click the three pink boxes', 'Click the three purple boxes']],
  ['UNIT_1.5/xml/en/m16.xml', ['Click on the pink buttons to find out more', 'Click on the purple buttons to find out more']],
]);

function insideRoot(p) {
  const rel = path.relative(root, p);
  return !!rel && !rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel);
}
function assertGeneratedTarget(p, label) {
  if (!insideRoot(p) || p === root || p === src || p === overlay) {
    throw new Error(`refusing to remove ${label}: ${p} is not a dedicated child of ${root}`);
  }
  if (fs.existsSync(p)) {
    const real = fs.realpathSync(p);
    if (!insideRoot(real)) throw new Error(`refusing to remove ${label}: resolves outside repository (${real})`);
    if (fs.lstatSync(p).isSymbolicLink()) throw new Error(`refusing to remove ${label}: symbolic link/junction`);
  }
}
assertGeneratedTarget(out, 'app/content');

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
// These three source lessons use UTF-16LE. Change only the now-incorrect colour instructions in the
// generated copies; unlink first so the source hard links are never written through.
for (const [rel, [before, after]] of COLOR_INSTRUCTIONS) {
  const to = path.join(out, rel);
  const raw = fs.readFileSync(to);
  if (raw[0] !== 0xff || raw[1] !== 0xfe) throw new Error(`${rel} is no longer UTF-16LE`);
  const needle = Buffer.from(before, 'utf16le');
  const at = raw.indexOf(needle);
  if (at < 0 || raw.indexOf(needle, at + needle.length) >= 0) throw new Error(`${rel}: expected one colour instruction`);
  const updated = Buffer.concat([raw.subarray(0, at), Buffer.from(after, 'utf16le'), raw.subarray(at + needle.length)]);
  fs.rmSync(to, { force: true });
  fs.writeFileSync(to, updated);
}
console.log(`content built: ${n} files, ${over} branded overlays, ${skipped} unused files skipped, ${COLOR_INSTRUCTIONS.size} instructions corrected -> ${out}`);
