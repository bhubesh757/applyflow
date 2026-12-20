import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, 'dist');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

// Generate crisp forest-green rounded icon with white checkmark PNG (no external image libs needed)
function generateIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const r = Math.round(size * 0.22);

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter byte
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      // Rounded rect mask
      const dx = Math.max(r - x, 0, x - (size - 1 - r));
      const dy = Math.max(r - y, 0, y - (size - 1 - r));
      const inside = dx * dx + dy * dy <= r * r;

      if (!inside) {
        raw[px] = raw[px + 1] = raw[px + 2] = raw[px + 3] = 0;
        continue;
      }

      // Normalized coordinates for checkmark
      const nx = x / size;
      const ny = y / size;
      const seg1 = distToSegment(nx, ny, 0.24, 0.54, 0.43, 0.72);
      const seg2 = distToSegment(nx, ny, 0.43, 0.72, 0.77, 0.30);
      const isCheck = Math.min(seg1, seg2) < 0.085;

      if (isCheck) {
        raw[px] = 255; raw[px + 1] = 255; raw[px + 2] = 255; raw[px + 3] = 255;
      } else {
        // Forest green #174034
        raw[px] = 0x17; raw[px + 1] = 0x40; raw[px + 2] = 0x34; raw[px + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = zlib.deflateSync(raw);

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - x1, py - y1);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - x2, py - y2);
  const b = c1 / c2;
  return Math.hypot(px - (x1 + b * vx), py - (y1 + b * vy));
}

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(path.join(distDir, 'src'), { recursive: true });
fs.mkdirSync(path.join(distDir, 'icons'), { recursive: true });
fs.mkdirSync(path.join(__dirname, 'icons'), { recursive: true });

for (const size of [16, 48, 128]) {
  const png = generateIconPng(size);
  fs.writeFileSync(path.join(__dirname, 'icons', `icon${size}.png`), png);
  fs.writeFileSync(path.join(distDir, 'icons', `icon${size}.png`), png);
}

fs.copyFileSync(path.join(__dirname, 'manifest.json'), path.join(distDir, 'manifest.json'));
for (const file of fs.readdirSync(path.join(__dirname, 'src'))) {
  fs.copyFileSync(path.join(__dirname, 'src', file), path.join(distDir, 'src', file));
}

// Validate manifest JSON
const manifest = JSON.parse(fs.readFileSync(path.join(distDir, 'manifest.json'), 'utf8'));
console.log(`Built ApplyFlow MV3 extension v${manifest.version} -> ${distDir}`);
