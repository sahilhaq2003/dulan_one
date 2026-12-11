/** Cryptographic helpers: hashing, tokens, AES-256-GCM at rest, TOTP (RFC 6238). */
import crypto from 'node:crypto';

export const sha256 = (s: string | Buffer): string => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 32): string => crypto.randomBytes(bytes).toString('base64url');
export const requestKey = (): string => crypto.randomBytes(24).toString('hex');

export function timingSafeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/** AES-256-GCM. Output: base64(iv[12] | tag[16] | ciphertext). */
export function encrypt(plain: string, keyB64: string): string {
  const key = Buffer.from(keyB64, 'base64');
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
export function decrypt(blob: string, keyB64: string): string {
  const raw = Buffer.from(blob, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', Buffer.from(keyB64, 'base64'), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}

// ------------------------------------------------------------------ TOTP (MFA)
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s: string): Buffer {
  const clean = s.replace(/=+$/, '').toUpperCase().replace(/\s/g, '');
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error('Invalid base32');
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
export const newTotpSecret = (): string => base32Encode(crypto.randomBytes(20));

export function totp(secret: string, at = Date.now(), step = 30, digits = 6): string {
  const counter = Math.floor(at / 1000 / step);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const code = ((h.readUInt32BE(o) & 0x7fffffff) % 10 ** digits).toString();
  return code.padStart(digits, '0');
}
/** Accepts the current code and one step either side (clock drift). */
export function verifyTotp(secret: string, code: string, at = Date.now()): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  return [-1, 0, 1].some((w) => timingSafeEqualStr(totp(secret, at + w * 30_000), code));
}
export const otpauthUrl = (secret: string, account: string, issuer = 'Dulan One') =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

// ------------------------------------------------------------------ uploads
/** Magic-byte sniffing for the file types we accept. Extension/MIME claims are not trusted. */
const SIGNATURES: { mime: string; ext: string[]; test: (b: Buffer) => boolean }[] = [
  { mime: 'image/png', ext: ['png'], test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/jpeg', ext: ['jpg', 'jpeg'], test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/gif', ext: ['gif'], test: (b) => b.subarray(0, 6).toString('ascii').startsWith('GIF8') },
  { mime: 'image/webp', ext: ['webp'], test: (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP' },
  { mime: 'application/pdf', ext: ['pdf'], test: (b) => b.subarray(0, 5).toString('ascii') === '%PDF-' },
  { mime: 'video/mp4', ext: ['mp4', 'm4v', 'mov'], test: (b) => b.subarray(4, 8).toString('ascii') === 'ftyp' },
  { mime: 'video/webm', ext: ['webm'], test: (b) => b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) },
  { mime: 'application/zip', ext: ['zip', 'docx', 'xlsx', 'pptx'], test: (b) => b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5 || b[2] === 7) },
  // Call recordings (sales calls).
  { mime: 'audio/mp4', ext: ['m4a'], test: (b) => b.subarray(4, 8).toString('ascii') === 'ftyp' },
  { mime: 'audio/mpeg', ext: ['mp3'], test: (b) => b.subarray(0, 3).toString('ascii') === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) },
  { mime: 'audio/wav', ext: ['wav'], test: (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WAVE' },
  { mime: 'audio/ogg', ext: ['ogg', 'opus'], test: (b) => b.subarray(0, 4).toString('ascii') === 'OggS' },
  { mime: 'text/csv', ext: ['csv', 'txt'], test: (b) => isPlainText(b) },
];
function isPlainText(b: Buffer): boolean {
  const sample = b.subarray(0, 4096);
  for (const c of sample) if (c === 0 || (c < 9) || (c > 13 && c < 32 && c !== 27)) return false;
  return true;
}
const OFFICE: Record<string, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
/** Returns the trusted MIME type or null if the content does not match an allowed type. */
export function sniffUpload(buf: Buffer, filename: string, opts: { allowHtml?: boolean } = {}): string | null {
  const ext = (filename.split('.').pop() ?? '').toLowerCase();
  // HTML is accepted only where explicitly allowed (campaign package proposals). It is served as an
  // attachment with nosniff + sandbox CSP and previewed in a script-less sandboxed iframe.
  if (opts.allowHtml && (ext === 'html' || ext === 'htm')) return isPlainText(buf) ? 'text/html' : null;
  for (const s of SIGNATURES) {
    if (s.test(buf) && s.ext.includes(ext)) return OFFICE[ext] ?? (ext === 'txt' ? 'text/plain' : s.mime);
  }
  return null;
}
/** Removes path components and control characters from user-supplied filenames. */
export const safeFilename = (name: string): string =>
  (name.split(/[\\/]/).pop() ?? 'file').replace(/[\x00-\x1f\x7f"<>|:*?]/g, '').slice(0, 200) || 'file';
