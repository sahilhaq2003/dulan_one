/** Dependency-free backend unit tests (run with `npm run test:unit` or `tsx --test`). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { totp, verifyTotp, base32Encode, base32Decode, encrypt, decrypt, sniffUpload, safeFilename, sha256, timingSafeEqualStr } from '../../lib/security.js';
import { csvCell, toCsv } from '../../lib/csv.js';

test('TOTP matches the RFC 6238 SHA-1 test vectors', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  // RFC 6238 Appendix B (8 digits) → last 6 digits are the 6-digit codes.
  assert.equal(totp(secret, 59_000), '287082');
  assert.equal(totp(secret, 1111111109_000), '081804');
  assert.equal(totp(secret, 1234567890_000), '005924');
  assert.equal(totp(secret, 2000000000_000), '279037');
  assert.ok(verifyTotp(secret, totp(secret, 1234567890_000 - 30_000), 1234567890_000), 'accepts previous step');
  assert.equal(verifyTotp(secret, '000000', 1234567890_000), false);
  assert.equal(verifyTotp(secret, 'abcdef'), false);
  assert.deepEqual(base32Decode(base32Encode(Buffer.from('hello world'))), Buffer.from('hello world'));
});

test('AES-256-GCM round-trips and detects tampering', () => {
  const key = crypto.randomBytes(32).toString('base64');
  const blob = encrypt('meta-page-token-123', key);
  assert.equal(decrypt(blob, key), 'meta-page-token-123');
  const raw = Buffer.from(blob, 'base64');
  raw[raw.length - 1] ^= 1;
  assert.throws(() => decrypt(raw.toString('base64'), key));
  assert.throws(() => decrypt(blob, crypto.randomBytes(32).toString('base64')));
});

test('upload sniffing trusts content, not names', () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
  const pdf = Buffer.from('%PDF-1.7\n...');
  const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64)]);
  const html = Buffer.from('<script>alert(1)</script>');
  assert.equal(sniffUpload(png, 'design.png'), 'image/png');
  assert.equal(sniffUpload(pdf, 'brief.pdf'), 'application/pdf');
  assert.equal(sniffUpload(exe, 'invoice.pdf'), null, 'executable disguised as PDF');
  assert.equal(sniffUpload(png, 'design.html'), null, 'image with html extension');
  assert.equal(sniffUpload(html, 'page.html'), null, 'html not allowed');
  assert.equal(sniffUpload(html, 'proposal.html', { allowHtml: true }), 'text/html', 'html allowed where opted in');
  assert.equal(sniffUpload(png, 'proposal.html', { allowHtml: true }), null, 'binary with html extension still rejected');
  assert.equal(sniffUpload(Buffer.from('name,phone\nA,077'), 'leads.csv'), 'text/csv');
  assert.equal(sniffUpload(Buffer.from([0, 1, 2, 3]), 'x.csv'), null, 'binary is not csv');
});

test('filenames cannot escape directories or inject headers', () => {
  assert.equal(safeFilename('../../etc/passwd'), 'passwd');
  assert.equal(safeFilename('C:\\Windows\\evil.exe'), 'evil.exe');
  assert.equal(safeFilename('a"\r\nb.pdf'), 'ab.pdf');
  assert.equal(safeFilename(''), 'file');
});

test('CSV export neutralises formula injection', () => {
  assert.equal(csvCell('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`);
  assert.equal(csvCell('+94 77 123'), "'+94 77 123");
  assert.equal(csvCell('-5000.50'), '-5000.50', 'negative numbers stay numeric');
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(toCsv([{ key: 'a', label: 'A' }], [{ a: 'x' }]), 'A\r\nx\r\n');
});

test('hash helpers', () => {
  assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.ok(timingSafeEqualStr('same', 'same'));
  assert.equal(timingSafeEqualStr('same', 'diff'), false);
  assert.equal(timingSafeEqualStr('short', 'longer'), false);
});
