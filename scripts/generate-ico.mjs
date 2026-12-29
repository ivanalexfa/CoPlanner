import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

/**
 * Generador puro en Node.js de `installer/assets/coplanner.ico`
 * Rasteriza el monograma exacto de `src/app/icon.svg` con supermuestreo 4x4
 * en formato PNG-in-ICO multi-resolución (16, 24, 32, 48, 256 px).
 */
export const ICO_SIZES = [16, 24, 32, 48, 256];

// Colores de marca (modo claro, nítidos sobre la barra de tareas y accesos directos)
const COLOR_C = [0x0f, 0x5c, 0x4d]; // #0F5C4D
const COLOR_O = [0x10, 0xb9, 0x81]; // #10B981

function inRect(x, y, x0, y0, x1, y1) {
  return x >= x0 && x <= x1 && y >= y0 && y <= y1;
}

/**
 * Geometría idéntica a src/app/icon.svg (viewBox 0..32 x 0..32):
 *   C: M1 5H17V9.2H5.4V22.8H17V27H1Z
 *   o: M14.5 11.5H29.5V27H14.5ZM18.7 15.7V22.8H25.3V15.7Z (evenodd)
 */
function sampleMonogram(x, y) {
  const inO =
    inRect(x, y, 14.5, 11.5, 29.5, 27.0) &&
    !inRect(x, y, 18.7, 15.7, 25.3, 22.8);
  if (inO) return [...COLOR_O, 255];

  const inC =
    inRect(x, y, 1.0, 5.0, 17.0, 9.2) ||
    inRect(x, y, 1.0, 5.0, 5.4, 27.0) ||
    inRect(x, y, 1.0, 22.8, 17.0, 27.0);
  if (inC) return [...COLOR_C, 255];

  return [0, 0, 0, 0];
}

function renderRgba(size) {
  const buf = Buffer.alloc(size * size * 4);
  const ss = size >= 128 ? 2 : 4;
  const totalSamples = ss * ss;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let aSum = 0;

      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const vx = ((px + (sx + 0.5) / ss) / size) * 32;
          const vy = ((py + (sy + 0.5) / ss) / size) * 32;
          const [r, g, b, a] = sampleMonogram(vx, vy);
          if (a > 0) {
            rSum += r * a;
            gSum += g * a;
            bSum += b * a;
            aSum += a;
          }
        }
      }

      const idx = (py * size + px) * 4;
      if (aSum > 0) {
        buf[idx] = Math.round(rSum / aSum);
        buf[idx + 1] = Math.round(gSum / aSum);
        buf[idx + 2] = Math.round(bSum / aSum);
        buf[idx + 3] = Math.round(aSum / totalSamples);
      }
    }
  }
  return buf;
}

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(size, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

export function buildIcoBuffer(sizes = ICO_SIZES) {
  const images = sizes.map((size) => ({
    size,
    png: encodePng(size, renderRgba(size)),
  }));

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(images.length, 4);

  const dir = Buffer.alloc(images.length * 16);
  let offset = header.length + dir.length;

  images.forEach((img, idx) => {
    const base = idx * 16;
    dir[base] = img.size >= 256 ? 0 : img.size; // width
    dir[base + 1] = img.size >= 256 ? 0 : img.size; // height
    dir[base + 2] = 0; // color palette
    dir[base + 3] = 0; // reserved
    dir.writeUInt16LE(1, base + 4); // planes
    dir.writeUInt16LE(32, base + 6); // bpp
    dir.writeUInt32LE(img.png.length, base + 8); // size
    dir.writeUInt32LE(offset, base + 12); // offset
    offset += img.png.length;
  });

  return Buffer.concat([header, dir, ...images.map((i) => i.png)]);
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const appDir = path.resolve(import.meta.dirname, "..");
  const outPath = path.join(appDir, "installer", "assets", "coplanner.ico");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const ico = buildIcoBuffer();
  fs.writeFileSync(outPath, ico);
  console.log(`[build:ico] Generado ${outPath} (${ico.length} bytes, ${ICO_SIZES.join(", ")} px)`);
}
