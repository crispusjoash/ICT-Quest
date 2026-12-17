const crypto = require('node:crypto');

const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const devicePattern = /^[0123456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$/;
const codePattern = /^[0123456789ABCDEFGHJKMNPQRSTVWXYZ]{12}$/;
const clean = value => String(value).trim().toUpperCase().replaceAll('-', '');
const format = value => value.match(/.{4}/g).join('-');

function encode(bytes, length) {
  let value = 0;
  let bits = 0;
  let result = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      result += alphabet[(value >>> bits) & 31];
      if (result.length === length) return result;
    }
  }
  throw new Error('Insufficient input for the activation code.');
}

function deriveKeyFromOwner(privateKey, product) {
  const bytes = crypto.createPrivateKey(privateKey).export({ type: 'pkcs8', format: 'der' });
  try {
    return Buffer.from(crypto.hkdfSync('sha256', bytes, Buffer.alloc(0), Buffer.from('Offline learner licence v3:' + product), 32));
  } finally { bytes.fill(0); }
}

function manualDeviceCode(device) {
  const digest = Buffer.from(device.slice(5), 'base64url');
  return format(encode(digest, 8));
}

function issueManual(device, key) {
  const id = clean(device);
  if (!devicePattern.test(id) || key.length !== 32) throw new Error('Enter a valid 8-character computer ID.');
  return format(encode(crypto.createHmac('sha256', key).update('Lifetime activation v3:' + id).digest(), 12));
}

function checkManual(code, device, key) {
  const supplied = clean(code);
  if (!key || !codePattern.test(supplied)) return false;
  const expected = clean(issueManual(manualDeviceCode(device), key));
  return crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
}

module.exports = { deriveKeyFromOwner, manualDeviceCode, issueManual, checkManual, isManualDevice: value => devicePattern.test(clean(value)) };
