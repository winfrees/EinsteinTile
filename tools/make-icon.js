/**
 * Generates the application icon from the derived Hat outline.
 *
 * No image libraries are available or wanted, so this rasterises the polygon
 * directly and writes PNG and ICO by hand — both are simple container formats
 * and Node already ships zlib and a CRC-free deflate.
 *
 * Run: npm run build && node tools/make-icon.js
 * Writes: apps/desktop/build/icon.ico and apps/desktop/build/icon.png
 */

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { HAT_OUTLINE } from "../build/packages/geometry/src/hat.js";
import { toCartesian } from "../build/packages/geometry/src/point.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "apps", "desktop", "build");

const BG = [0x14, 0x16, 0x1a, 0xff];
const FILL = [0xe0, 0xa3, 0x41, 0xff];
const STROKE = [0x0d, 0x0f, 0x12, 0xff];

// --- PNG ---------------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** Encode RGBA pixels as a PNG. */
function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  // 10..12 are compression, filter and interlace methods, all zero.

  // One filter byte (0 = none) per scanline.
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const src = y * width * 4;
    const dst = y * (1 + width * 4);
    raw[dst] = 0;
    rgba.copy(raw, dst + 1, src, src + width * 4);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// --- ICO ---------------------------------------------------------------------

/** Wrap PNG images in an ICO container. Vista and later accept PNG entries. */
function encodeIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(images.length, 4);

  const entries = [];
  let offset = 6 + images.length * 16;
  for (const { size, png } of images) {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size; // 0 means 256
    e[1] = size >= 256 ? 0 : size;
    e[2] = 0; // palette size
    e[3] = 0; // reserved
    e.writeUInt16LE(1, 4); // colour planes
    e.writeUInt16LE(32, 6); // bits per pixel
    e.writeUInt32BE(0, 8);
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    entries.push(e);
    offset += png.length;
  }

  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

// --- geometry ----------------------------------------------------------------

const poly = HAT_OUTLINE.map((p) => {
  const { x, y } = toCartesian(p);
  return [x, -y]; // screen-space y points down
});

const xs = poly.map((p) => p[0]);
const ys = poly.map((p) => p[1]);
const bounds = {
  minX: Math.min(...xs),
  maxX: Math.max(...xs),
  minY: Math.min(...ys),
  maxY: Math.max(...ys),
};

function inside(px, py, pts) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      hit = !hit;
    }
  }
  return hit;
}

function distanceToEdges(px, py, pts) {
  let best = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [x1, y1] = pts[j];
    const [x2, y2] = pts[i];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    let t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    best = Math.min(best, Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)));
  }
  return best;
}

/** Render the Hat at `size` x `size`, 3x3 supersampled. */
function render(size) {
  const pad = size * 0.13;
  const avail = size - 2 * pad;
  const scale = Math.min(
    avail / (bounds.maxX - bounds.minX),
    avail / (bounds.maxY - bounds.minY),
  );
  const w = (bounds.maxX - bounds.minX) * scale;
  const h = (bounds.maxY - bounds.minY) * scale;
  const ox = (size - w) / 2 - bounds.minX * scale;
  const oy = (size - h) / 2 - bounds.minY * scale;
  const pts = poly.map(([x, y]) => [x * scale + ox, y * scale + oy]);

  const stroke = Math.max(1, size * 0.018);
  const radius = size * 0.22;
  const ss = 3;
  const rgba = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let acc = [0, 0, 0, 0];
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const px = x + (sx + 0.5) / ss;
          const py = y + (sy + 0.5) / ss;
          const c = sample(px, py, pts, stroke, size, radius);
          for (let k = 0; k < 4; k++) acc[k] += c[k];
        }
      }
      const i = (y * size + x) * 4;
      for (let k = 0; k < 4; k++) rgba[i + k] = Math.round(acc[k] / (ss * ss));
    }
  }
  return rgba;
}

function sample(px, py, pts, stroke, size, radius) {
  // Rounded-square background.
  const cx = Math.min(Math.max(px, radius), size - radius);
  const cy = Math.min(Math.max(py, radius), size - radius);
  if (Math.hypot(px - cx, py - cy) > radius) return [0, 0, 0, 0];

  const d = distanceToEdges(px, py, pts);
  if (d <= stroke) return STROKE;
  return inside(px, py, pts) ? FILL : BG;
}

// --- main --------------------------------------------------------------------

mkdirSync(OUT_DIR, { recursive: true });

// The ICO stops at 256: entries larger than that are not representable in the
// format's single-byte dimension fields. Linux takes a plain PNG instead, and
// electron-builder wants 512 there — it is what the desktop and the AppImage
// thumbnailer scale down from.
const ICO_SIZES = [256, 128, 64, 48, 32, 16];
const PNG_SIZE = 512;

const images = ICO_SIZES.map((size) => ({ size, png: encodePng(size, size, render(size)) }));
const ico = encodeIco(images);
const png = encodePng(PNG_SIZE, PNG_SIZE, render(PNG_SIZE));

writeFileSync(join(OUT_DIR, "icon.png"), png);
writeFileSync(join(OUT_DIR, "icon.ico"), ico);

console.log(`icon.png  ${png.length} bytes (${PNG_SIZE}x${PNG_SIZE})`);
console.log(`icon.ico  ${ico.length} bytes (${ICO_SIZES.join(", ")})`);
