// Builds a portable Windows folder: dist/ICT-Learning-win32-x64/ICT Learning.exe (no installer, nothing is installed).
// Requires app/content (run scripts/build-brand.ps1 first) and node_modules/electron/dist.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const outRoot = path.join(root, 'dist', 'ICT-Learning-win32-x64');
const electronDist = path.join(root, 'node_modules', 'electron', 'dist');
const content = path.join(root, 'app', 'content');

if (!fs.existsSync(path.join(content, 'index.swf'))) throw new Error('app/content missing - run scripts/build-brand.ps1');
fs.rmSync(outRoot, { recursive: true, force: true });
fs.cpSync(electronDist, outRoot, { recursive: true });
fs.renameSync(path.join(outRoot, 'electron.exe'), path.join(outRoot, 'ICT Learning.exe'));
fs.rmSync(path.join(outRoot, 'resources', 'default_app.asar'), { force: true });

const app = path.join(outRoot, 'resources', 'app');
fs.mkdirSync(path.join(app, 'vendor'), { recursive: true });
fs.cpSync(path.join(root, 'src'), path.join(app, 'src'), { recursive: true });
fs.cpSync(path.join(root, 'vendor', 'ruffle'), path.join(app, 'vendor', 'ruffle'), { recursive: true, filter: (s) => !s.endsWith('.map') });
fs.cpSync(content, path.join(app, 'app', 'content'), { recursive: true, dereference: true });
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: 'ict-learning', productName: 'ICT Learning', version: '0.2.0', main: 'src/main.js' }, null, 2));
fs.copyFileSync(path.join(root, 'PORTABLE-README.txt'), path.join(outRoot, 'README.txt'));
console.log('portable build ->', outRoot);
