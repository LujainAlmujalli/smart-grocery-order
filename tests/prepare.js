// Builds the test copies from the project files. Run it before the tests, and after any edit.
//   site/  the project in browser-only demo mode (no Firebase), so tests never write to the real database
//   fb/    the project with a fake Firebase config, used with a mocked service
//   rest/  the restaurant example settings (only if stores/restaurant.config.js exists)
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..');
const here = (...p) => path.join(__dirname, ...p);
const cp = (f, d, to) => fs.copyFileSync(path.join(ROOT, f), here(d, to || path.basename(f)));
['site', 'fb', 'rest'].forEach(d => fs.rmSync(here(d), { recursive: true, force: true }));
['site', 'fb', 'out'].forEach(d => fs.mkdirSync(here(d), { recursive: true }));

const PAGES = ['index.html', 'admin.html', 'store.config.js', 'privacy.html', 'logo.svg', 'apple-touch-icon.png'];
PAGES.forEach(f => { cp(f, 'site'); cp(f, 'fb'); });

const be = fs.readFileSync(path.join(ROOT, 'backend.js'), 'utf8');
const m = be.match(/const FIREBASE_CONFIG = (null|\{[\s\S]*?\});/);
if (!m) throw new Error('FIREBASE_CONFIG was not found in backend.js');
const local = be.replace(m[0], 'const FIREBASE_CONFIG = null;');
fs.writeFileSync(here('site', 'backend.js'), local);
fs.writeFileSync(here('fb', 'backend.js'), be.replace(m[0], 'const FIREBASE_CONFIG = { apiKey: "fake", authDomain: "fake.firebaseapp.com", projectId: "fake", appId: "fake" };'));

if (fs.existsSync(path.join(ROOT, 'stores/restaurant.config.js'))) {
  fs.mkdirSync(here('rest'));
  ['index.html', 'admin.html', 'privacy.html'].forEach(f => cp(f, 'rest'));
  cp('stores/restaurant.config.js', 'rest', 'store.config.js');
  fs.writeFileSync(here('rest', 'backend.js'), local);
}

// a large random picture (3000 x 2000) for the photo-shrinking test
function noisePng(file, w, h) {
  const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), end = Buffer.alloc(4);
    len.writeUInt32BE(data.length); end.writeUInt32BE(crc(body)); return Buffer.concat([len, body, end]);
  };
  const raw = crypto.randomBytes((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0; // row filter: none
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]));
}
noisePng(here('out', 'big.png'), 3000, 2000);
console.log('test copies ready');
