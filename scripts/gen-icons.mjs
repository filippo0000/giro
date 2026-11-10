// Disegna le icone PNG dell'app senza librerie esterne (sfondo corallo + bussola bianca).
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const pub = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public');
mkdirSync(pub, { recursive: true });

const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };

function png(size, pad) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const cx = size / 2, cy = size / 2, R = size * (0.5 - pad) * 0.62, ring = size * 0.045;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const t = (x + y) / (2 * size);
      let r = 233 - 30 * t, g = 94 - 30 * t, b = 62 + 10 * t; // sfondo corallo sfumato
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
      let w = 0; // quanto bianco (0..1)
      w = Math.max(w, 1 - Math.min(1, Math.abs(d - R) - ring / 2)); // anello
      // ago della bussola: rombo ruotato di 45°
      const u = (dx + dy) / Math.SQRT2, v = (dx - dy) / Math.SQRT2;
      const inNeedle = Math.abs(u) / (R * 0.2) + Math.abs(v) / (R * 0.72) <= 1;
      if (inNeedle) w = 1;
      w = Math.max(0, Math.min(1, w));
      if (inNeedle && v > 0) { r = 255; g = 235; b = 225; w = 0; } // metà ago più scura
      const i = y * (size * 4 + 1) + 1 + x * 4;
      raw[i] = Math.round(r + (255 - r) * w); raw[i + 1] = Math.round(g + (255 - g) * w); raw[i + 2] = Math.round(b + (255 - b) * w); raw[i + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

writeFileSync(resolve(pub, 'icon-192.png'), png(192, 0.08));
writeFileSync(resolve(pub, 'icon-512.png'), png(512, 0.08));
writeFileSync(resolve(pub, 'icon-maskable-512.png'), png(512, 0.16));
writeFileSync(resolve(pub, 'apple-touch-icon.png'), png(180, 0.08));
console.log('Icone create in public/.');
