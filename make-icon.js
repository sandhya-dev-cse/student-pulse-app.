const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const outPath = path.join(__dirname, '..', 'assets', 'icon.png');
if (fs.existsSync(outPath)) process.exit(0);

fs.mkdirSync(path.dirname(outPath), { recursive: true });

const size = 1024;
const raw = Buffer.alloc(size * (1 + size * 4));

for (let y = 0; y < size; y++) {
  const rowStart = y * (1 + size * 4);
  raw[rowStart] = 0; // filter type 0
  for (let x = 0; x < size; x++) {
    const idx = rowStart + 1 + x * 4;
    const dx = x - size / 2;
    const dy = y - size / 2;
    const dist = Math.hypot(dx, dy);

    // Deep obsidian background with subtle midnight blue radial glow
    let r = 4, g = 7, b = 13;
    if (dist < 420) {
      const glow = 1 - dist / 420;
      r = Math.round(4 + glow * 14);
      g = Math.round(7 + glow * 32);
      b = Math.round(13 + glow * 72);
    }
    // Electric-blue ring
    if (dist >= 260 && dist <= 300) {
      r = 37; g = 99; b = 235;
    }
    // Glowing cyan checkmark / pulse core
    const inLeft = dx >= -130 && dx <= -20 && Math.abs(dy - (dx + 75)) < 26;
    const inRight = dx >= -25 && dx <= 150 && Math.abs(dy - (-dx + 35)) < 26;
    if (inLeft || inRight) {
      r = 56; g = 189; b = 248;
    }

    raw[idx] = r;
    raw[idx + 1] = g;
    raw[idx + 2] = b;
    raw[idx + 3] = 255;
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(size, 0);
ihdr.writeUInt32BE(size, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
const idat = zlib.deflateSync(raw, { level: 6 });

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', idat),
  chunk('IEND', Buffer.alloc(0)),
]);

fs.writeFileSync(outPath, png);
console.log('Generated assets/icon.png');
