/**
 * @module scripts/build-icon
 * Generates the unified 256x256 Bauhaus 4-tile Windows ICO file at `assets/together.ico`.
 * Zero external dependencies — encodes raw RGBA pixels -> PNG -> ICO container directly.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function buildMetroPngBuffer() {
  const size = 256;
  const raw = Buffer.alloc(size * (1 + size * 4));

  function setPixel(x, y, r, g, b, a = 255) {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const rowStart = y * (1 + size * 4) + 1;
    const idx = rowStart + x * 4;
    raw[idx] = r;
    raw[idx + 1] = g;
    raw[idx + 2] = b;
    raw[idx + 3] = a;
  }

  function fillRect(x0, y0, w, h, rgb) {
    const [r, g, b, a = 255] = rgb;
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        setPixel(x, y, r, g, b, a);
      }
    }
  }

  for (let y = 0; y < size; y++) {
    raw[y * (1 + size * 4)] = 0;
  }

  // Deep obsidian background (#0A0D12)
  fillRect(0, 0, size, size, [10, 13, 18]);

  // Crisp 2px cobalt-slate inner frame highlight (#1F2D42)
  fillRect(6, 6, 244, 2, [31, 45, 66]);
  fillRect(6, 248, 244, 2, [31, 45, 66]);
  fillRect(6, 6, 2, 244, [31, 45, 66]);
  fillRect(248, 6, 2, 244, [31, 45, 66]);

  // 4 Futuristic Win10/Win8.1 Cobalt-Cyan Fluent tiles with 16px margin and 12px dark grout
  const tiles = [
    { x: 16, y: 16, w: 106, h: 106, color: [0, 120, 212], hi: [56, 189, 248] },
    { x: 134, y: 16, w: 106, h: 106, color: [0, 153, 188], hi: [72, 212, 240] },
    { x: 16, y: 134, w: 106, h: 106, color: [43, 136, 216], hi: [96, 178, 244] },
    { x: 134, y: 134, w: 106, h: 106, color: [0, 183, 195], hi: [84, 224, 232] }
  ];

  for (const tile of tiles) {
    fillRect(tile.x, tile.y, tile.w, tile.h, tile.color);
    fillRect(tile.x, tile.y, tile.w, 3, tile.hi);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

/**
 * Generate a 256x256 Bauhaus 4-tile Windows ICO buffer containing a PNG image.
 * @returns {Buffer}
 */
export function buildMetroIconBuffer() {
  const png = buildMetroPngBuffer();
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header[6] = 0;
  header[7] = 0;
  header[8] = 0;
  header[9] = 0;
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18);
  return Buffer.concat([header, png]);
}

/**
 * Write the Antigravity Together ICO file to disk.
 * @param {string} [outputPath]
 * @returns {string}
 */
export function writeMetroIcon(outputPath = path.join(PROJECT_ROOT, "assets/together.ico")) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, buildMetroIconBuffer());
  return outputPath;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const out = writeMetroIcon();
  console.log(`Generated icon: ${out}`);
}
