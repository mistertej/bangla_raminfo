// Passwords for portal accounts, and uploaded files.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DEMO_PASSWORD = 'Demo@1234';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: crypto.scryptSync(String(password), salt, 32).toString('hex') };
}
function checkPassword(user, password) {
  if (!user.pass) return false;
  const got = crypto.scryptSync(String(password), user.pass.salt, 32);
  return crypto.timingSafeEqual(got, Buffer.from(user.pass.hash, 'hex'));
}
const strongEnough = p => typeof p === 'string' && p.length >= 8 && p.length <= 64 && /[A-Za-z]/.test(p) && /\d/.test(p);

const TYPES = [
  ['pdf', 'application/pdf', b => b.subarray(0, 5).toString() === '%PDF-'],
  ['png', 'image/png', b => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))],
  ['jpg', 'image/jpeg', b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff]
];
const MAX = 600 * 1024;

/** check an uploaded data URL by its content; returns { buf, ext, type } or null */
function readUpload(dataUrl) {
  const m = /^data:[\w/+.-]*;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return null;
  const buf = Buffer.from(m[1], 'base64');
  if (!buf.length || buf.length > MAX) return null;
  const kind = TYPES.find(t => t[2](buf));
  return kind ? { buf, ext: kind[0], type: kind[1] } : null;
}
function saveUpload(dir, upload) {
  const id = crypto.randomBytes(12).toString('hex');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, id + '.' + upload.ext), upload.buf);
  return id;
}

module.exports = { DEMO_PASSWORD, hashPassword, checkPassword, strongEnough, readUpload, saveUpload, MAX };
