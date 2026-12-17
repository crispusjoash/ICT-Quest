// Builds a portable Windows folder: dist/ICT-Quest-win32-x64/ICT Quest.exe (no installer, nothing is installed).
// Requires app/content (run scripts/build-brand.ps1 first) and node_modules/electron/dist.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const distRoot = path.join(root, 'dist');
const outRoot = path.join(distRoot, 'ICT-Quest-win32-x64');
const electronDist = process.env.ICTL_ELECTRON_DIST || path.join(root, 'node_modules', 'electron', 'dist');
const content = path.join(root, 'app', 'content');
const verifier = path.join(process.env.LOCALAPPDATA, 'JifunzeHubJSS-Owner', 'ICTQuestV1-manual-verifier.bin');

if (!fs.existsSync(path.join(content, 'index.swf'))) throw new Error('app/content missing - run scripts/build-brand.ps1');
if (!fs.existsSync(path.join(electronDist, 'electron.exe'))) throw new Error('The unpacked Electron runtime is missing.');
if (!fs.existsSync(verifier) || fs.statSync(verifier).size !== 32) throw new Error('Prepare the ICT Quest v1 verifier before packaging.');
fs.mkdirSync(distRoot, { recursive: true });
for (const target of [distRoot, outRoot]) {
  if (!fs.existsSync(target)) continue;
  if (fs.lstatSync(target).isSymbolicLink()) throw new Error(`refusing reparse point: ${target}`);
  const relative = path.relative(root, fs.realpathSync(target));
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw new Error(`refusing target outside repository: ${target}`);
  }
}
fs.rmSync(outRoot, { recursive: true, force: true });
fs.cpSync(electronDist, outRoot, { recursive: true });
fs.renameSync(path.join(outRoot, 'electron.exe'), path.join(outRoot, 'ICT Quest.exe'));
fs.rmSync(path.join(outRoot, 'resources', 'default_app.asar'), { force: true });

const app = path.join(outRoot, 'resources', 'app');
fs.mkdirSync(path.join(app, 'vendor'), { recursive: true });
fs.cpSync(path.join(root, 'src'), path.join(app, 'src'), { recursive: true });
fs.copyFileSync(verifier, path.join(app, 'src', 'activation', 'manual-verifier.bin'));
fs.cpSync(path.join(root, 'vendor', 'ruffle'), path.join(app, 'vendor', 'ruffle'), { recursive: true, filter: (s) => !s.endsWith('.map') });
fs.cpSync(content, path.join(app, 'app', 'content'), { recursive: true, dereference: true });
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: 'ict-quest', productName: 'ICT Quest', version: '0.2.0', main: 'src/main.js' }, null, 2));
fs.copyFileSync(path.join(root, 'PORTABLE-README.txt'), path.join(outRoot, 'README.txt'));
console.log('portable build ->', outRoot);
