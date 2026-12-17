// Builds the universal (Windows 7 - 11, 32-bit + 64-bit) staging tree used by the installer:
//   dist/universal/content/            course content, shared by both architectures
//   dist/universal/x64/ICT Quest.exe   Electron 22.3.27 win32-x64 + src + vendor
//   dist/universal/ia32/ICT Quest.exe  Electron 22.3.27 win32-ia32 + src + vendor
// Electron 22 is the last line that runs on Windows 7/8/8.1. The zips are expected in ICTL_ELECTRON22_DIR
// (default E:\ICT-Quest\electron22) and are checked against the SHASUMS256.txt published with the release.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const VERSION = '22.3.27';
const root = path.join(__dirname, '..');
const zipDir = process.env.ICTL_ELECTRON22_DIR || path.join(__dirname, '..', 'vendor', 'electron22');
const out = path.join(root, 'dist', 'universal');
const content = path.join(root, 'app', 'content');
const verifier = path.join(process.env.LOCALAPPDATA, 'JifunzeHubJSS-Owner', 'ICTQuestV1-manual-verifier.bin');

function sha256(file) {
  const h = crypto.createHash('sha256');
  h.update(fs.readFileSync(file));
  return h.digest('hex');
}

function guard(target) {
  const rel = path.relative(root, target);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`refusing target outside repository: ${target}`);
  if (fs.existsSync(target) && fs.lstatSync(target).isSymbolicLink()) throw new Error(`refusing reparse point: ${target}`);
}

if (!fs.existsSync(path.join(content, 'index.swf'))) throw new Error('app/content missing - run scripts/build-brand.ps1');
if (!fs.existsSync(verifier) || fs.statSync(verifier).size !== 32) throw new Error('Prepare the ICT Quest v1 verifier before packaging.');
guard(out);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const sums = fs.readFileSync(path.join(zipDir, 'SHASUMS256.txt'), 'utf8');
for (const arch of ['x64', 'ia32']) {
  const zipName = `electron-v${VERSION}-win32-${arch}.zip`;
  const zip = path.join(zipDir, zipName);
  const line = sums.split(/\r?\n/).find((l) => l.trim().endsWith(zipName));
  if (!line) throw new Error(`${zipName} not listed in SHASUMS256.txt`);
  const want = line.trim().split(/\s+/)[0];
  if (sha256(zip) !== want) throw new Error(`${zipName} does not match its published SHA-256`);

  const dir = path.join(out, arch);
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('tar.exe', ['-xf', zip, '-C', dir], { stdio: 'inherit' });
  fs.renameSync(path.join(dir, 'electron.exe'), path.join(dir, 'ICT Quest.exe'));
  fs.rmSync(path.join(dir, 'resources', 'default_app.asar'), { force: true });

  const app = path.join(dir, 'resources', 'app');
  fs.mkdirSync(path.join(app, 'vendor'), { recursive: true });
  fs.cpSync(path.join(root, 'src'), path.join(app, 'src'), { recursive: true });
  fs.copyFileSync(verifier, path.join(app, 'src', 'activation', 'manual-verifier.bin'));
  fs.cpSync(path.join(root, 'vendor', 'ruffle'), path.join(app, 'vendor', 'ruffle'), { recursive: true, filter: (s) => !s.endsWith('.map') });
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: 'ict-quest', productName: 'ICT Quest', version: '0.3.0', main: 'src/main.js' }, null, 2));
  console.log(`${arch}: ${path.join(dir, 'ICT Quest.exe')}`);
}

fs.cpSync(content, path.join(out, 'content'), { recursive: true, dereference: true });
fs.copyFileSync(path.join(root, 'PORTABLE-README.txt'), path.join(out, 'README.txt'));
console.log('universal staging tree ->', out);
