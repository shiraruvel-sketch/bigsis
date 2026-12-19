// Generates the PWA PNG icons (no external deps): purple rounded square + white heart.
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";

const PURPLE = [0x25, 0x1b, 0x5b];
const LAVENDER = [0xed, 0xe7, 0xf6];

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function render(size, maskable) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const radius = maskable ? 0 : size * 0.22;
  const SS = 3; // supersampling
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let bg = 0, heart = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
        // rounded square
        const dx = Math.max(radius - px, px - (size - radius), 0);
        const dy = Math.max(radius - py, py - (size - radius), 0);
        if (radius === 0 || dx * dx + dy * dy <= radius * radius) bg++;
        // heart: (x^2 + y^2 - 1)^3 - x^2 y^3 <= 0
        const scale = size * (maskable ? 0.24 : 0.3);
        const hx = (px - size / 2) / scale;
        const hy = -(py - size * 0.52) / scale;
        const a = hx * hx + hy * hy - 1;
        if (a * a * a - hx * hx * hy * hy * hy <= 0) heart++;
      }
      const n = SS * SS;
      const h = heart / n;
      const col = PURPLE.map((p, i) => Math.round(p * (1 - h) + LAVENDER[i] * h));
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = col[0]; raw[o + 1] = col[1]; raw[o + 2] = col[2];
      raw[o + 3] = Math.round((bg / n) * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

mkdirSync("public/icons", { recursive: true });
writeFileSync("public/icons/icon-192.png", render(192, false));
writeFileSync("public/icons/icon-512.png", render(512, false));
writeFileSync("public/icons/icon-maskable-512.png", render(512, true));
writeFileSync("public/icons/apple-touch-icon.png", render(180, true));
console.log("icons generated");

// Android launcher icons (Capacitor project), same artwork.
import { existsSync, rmSync } from "node:fs";
const RES = "android/app/src/main/res";
if (existsSync(RES)) {
  const densities = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
  for (const [d, size] of Object.entries(densities)) {
    mkdirSync(`${RES}/mipmap-${d}`, { recursive: true });
    writeFileSync(`${RES}/mipmap-${d}/ic_launcher.png`, render(size, false));
    writeFileSync(`${RES}/mipmap-${d}/ic_launcher_round.png`, render(size, false));
    rmSync(`${RES}/mipmap-${d}/ic_launcher_foreground.png`, { force: true });
  }
  // Use the legacy PNG icons instead of Capacitor's default adaptive icon.
  rmSync(`${RES}/mipmap-anydpi-v26`, { recursive: true, force: true });
}
