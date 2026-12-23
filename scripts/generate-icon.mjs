import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const size = 180;
const raw = Buffer.alloc(size * (1 + size * 4));

const cx = size / 2;
const cy = size / 2;

for (let y = 0; y < size; y++) {
  const rowStart = y * (1 + size * 4);
  raw[rowStart] = 0;
  for (let x = 0; x < size; x++) {
    const px = rowStart + 1 + x * 4;
    const dx = x - cx;
    const dy = y - cy;
    const dist = Math.hypot(dx, dy);

    let r = 17;
    let g = 22;
    let b = 29;
    const a = 255;

    if (dist >= 43 && dist <= 51) {
      r = 124;
      g = 152;
      b = 173;
    } else if (Math.abs(dx) <= 4 && dy >= -32 && dy <= 4) {
      r = 124;
      g = 152;
      b = 173;
    } else if (dx >= 0 && dx <= 22 && Math.abs(dy - dx * 0.65) <= 4.5) {
      r = 124;
      g = 152;
      b = 173;
    }

    raw[px] = r;
    raw[px + 1] = g;
    raw[px + 2] = b;
    raw[px + 3] = a;
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(size, 0);
ihdr.writeUInt32BE(size, 4);
ihdr[8] = 8;
ihdr[9] = 6;
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const idat = zlib.deflateSync(raw);
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', idat),
  chunk('IEND', Buffer.alloc(0)),
]);

const outPath = path.resolve('public', 'apple-touch-icon.png');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, png);
console.log(`Generata icona iOS ${outPath}`);
