const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { checkManual, manualDeviceCode } = require('./manual-licence.cjs');

const PREFIX = 'JSS1';
const devicePattern = /^JSS1-[A-Za-z0-9_-]{43}$/;
const shortDevicePattern = /^JSS2-[A-Za-z0-9_-]{16}$/;
const compactLicencePattern = /^JSS2\.([A-Za-z0-9_-]{86})$/;

function shortDeviceCode(device) {
  if (!devicePattern.test(device)) throw new Error('Invalid Windows computer identifier.');
  return 'JSS2-' + device.slice(5, 21);
}

const lifetimePayload = device => Buffer.from('JifunzeHubJSS\0lifetime\0' + device);

function windowsDeviceCode() {
  const reg = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
  for (const view of ['/reg:64', '/reg:32']) {
    try {
      const result = execFileSync(reg, ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', view],
        { encoding: 'utf8', windowsHide: true, timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] });
      const id = result.match(/MachineGuid\s+REG_SZ\s+([a-f\d-]{36})\s*$/im)?.[1];
      if (id) return PREFIX + '-' + crypto.createHash('sha256').update('com.jifunzehub.jss\0' + id.toLowerCase()).digest('base64url');
    } catch { /* Try the alternate Windows registry view. */ }
  }
  throw new Error('Windows could not read the device identifier.');
}

function issue(device, privateKey) {
  if (shortDevicePattern.test(device)) {
    return 'JSS2.' + crypto.sign(null, lifetimePayload(device), privateKey).toString('base64url');
  }
  if (!devicePattern.test(device)) throw new Error('Enter a valid JSS computer code.');
  const payload = Buffer.from(JSON.stringify({ product: 'JifunzeHubJSS', version: 1, device }));
  return [PREFIX, payload.toString('base64url'), crypto.sign(null, payload, privateKey).toString('base64url')].join('.');
}

function check(code, device, publicKey, manualKey) {
  if (typeof code !== 'string' || code.length > 1024) return 'invalid';
  if (checkManual(code, device, manualKey)) return 'valid';
  const compact = compactLicencePattern.exec(code.trim());
  if (compact) {
    try {
      const signature = Buffer.from(compact[1], 'base64url');
      return crypto.verify(null, lifetimePayload(shortDeviceCode(device)), publicKey, signature) ? 'valid' : 'invalid';
    } catch { return 'invalid'; }
  }
  const parts = code.trim().split('.');
  if (parts.length !== 3 || parts[0] !== PREFIX || parts.slice(1).some(part => !/^[A-Za-z0-9_-]+$/.test(part))) return 'invalid';
  try {
    const payload = Buffer.from(parts[1], 'base64url');
    if (!crypto.verify(null, payload, publicKey, Buffer.from(parts[2], 'base64url'))) return 'invalid';
    const record = JSON.parse(payload);
    if (record.product !== 'JifunzeHubJSS' || record.version !== 1 || !devicePattern.test(record.device)) return 'invalid';
    return record.device === device ? 'valid' : 'wrong-device';
  } catch {
    return 'invalid';
  }
}

function createStore(directory, device, publicKey, { manualKey, sharedDirectory } = {}) {
  const slots = ['licence-a.txt', 'licence-b.txt'].map(name => path.join(directory, name));
  const sharedFile = sharedDirectory && path.join(sharedDirectory, 'licence.txt');
  const copies = sharedFile ? [sharedFile, ...slots] : slots;
  const displayDevice = manualKey ? manualDeviceCode(device) : shortDeviceCode(device);
  const identity = { device: displayDevice, manual: Boolean(manualKey) };
  const verify = code => check(code, device, publicKey, manualKey);
  function read(file) {
    let fd;
    try {
      fd = fs.openSync(file, 'r');
      const data = Buffer.alloc(1025);
      const size = fs.readSync(fd, data, 0, data.length, 0);
      return size < data.length ? data.subarray(0, size).toString('utf8').trim() : '';
    }
    catch (err) { if (err.code === 'ENOENT') return null; throw err; }
    finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  function write(file, code) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = file + '.' + crypto.randomUUID() + '.tmp';
    try {
      const fd = fs.openSync(temporary, 'wx', 0o600);
      try {
        fs.writeFileSync(fd, code + '\n', 'utf8');
        fs.fsyncSync(fd);
      } finally { fs.closeSync(fd); }
      fs.renameSync(temporary, file);
      if (read(file) !== code || verify(code) !== 'valid') throw new Error('Activation read-back failed.');
    } finally {
      try { fs.unlinkSync(temporary); } catch (err) { if (err.code !== 'ENOENT') throw err; }
    }
  }
  function status() {
    const records = copies.map(file => {
      try { return { file, code: read(file) }; }
      catch { return { file, unreadable: true }; }
    });
    const trusted = records.find(record => verify(record.code) === 'valid');
    if (trusted) {
      for (const record of records) {
        if (!record.unreadable && verify(record.code) !== 'valid') {
          try { write(record.file, trusted.code); } catch { /* The valid copy stays available. */ }
        }
      }
      return { active: true, ...identity };
    }
    if (records.some(record => record.file !== sharedFile && record.unreadable)) return { active: false, ...identity, reason: 'storage' };
    if (records.some(record => verify(record.code) === 'wrong-device')) return { active: false, ...identity, reason: 'wrong-device' };
    return { active: false, ...identity, reason: records.some(record => record.code != null) ? 'damaged' : 'missing' };
  }
  function activate(input) {
    const result = verify(input);
    if (result !== 'valid') return { active: false, reason: result };
    if (status().active) return { active: true, ...identity };
    const code = input.trim();
    for (const slot of copies) {
      try { write(slot, code); }
      catch { /* Test the other copy before reporting a storage failure. */ }
    }
    const saved = status();
    return saved.active ? saved : { active: false, ...identity, reason: 'storage' };
  }
  return { status, activate };
}

module.exports = { windowsDeviceCode, shortDeviceCode, issue, check, createStore };
