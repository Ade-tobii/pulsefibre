import { createCipheriv, createDecipheriv, randomBytes, randomInt } from 'node:crypto';
import { config } from '../config/index.js';

const ALGO = 'aes-256-gcm';

/** Encrypt a short secret. Output: base64(iv).base64(tag).base64(ciphertext) */
export function encrypt(plain) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, config.encryptionKey, iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}

export function decrypt(payload) {
  const [iv, tag, enc] = String(payload)
    .split('.')
    .map((p) => Buffer.from(p, 'base64'));
  const decipher = createDecipheriv(ALGO, config.encryptionKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
}

// No 0/O/1/l/I so tenants can read the password off a phone screen without mistakes.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function generatePassword(length = 8) {
  let out = '';
  for (let i = 0; i < length; i += 1) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}
