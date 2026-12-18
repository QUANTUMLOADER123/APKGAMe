// Generates neon launcher icons (PNG) without any dependencies.
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function makePNG(size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const cx = size / 2, cy = size / 2;
  // ship triangle (pointing up), in unit coords relative to center
  const tri = [[0, -0.34], [-0.26, 0.24], [-0.12, 0.08], [0.26, 0.24]];
  function inTri(x, y) {
    // barycentric-ish: use winding via sign tests on 3 main verts
    const [ax, ay] = tri[0], [bx, by] = tri[1], [cx2, cy2] = tri[3];
    const d = (by - cy2) * (ax - cx2) + (cx2 - bx) * (ay - cy2);
    const l1 = ((by - cy2) * (x - cx2) + (cx2 - bx) * (y - cy2)) / d;
    const l2 = ((cy2 - ay) * (x - cx2) + (ax - cx2) * (y - cy2)) / d;
    const l3 = 1 - l1 - l2;
    return l1 >= 0 && l2 >= 0 && l3 >= 0;
  }
  let pos = 0;
  for (let y = 0; y < size; y++) {
    raw[pos++] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const nx = (x - cx) / size, ny = (y - cy) / size;
      const dist = Math.hypot(nx, ny);
      // background radial
      let r = 4 + 6 * (1 - dist), g = 5 + 9 * (1 - dist), b = 13 + 21 * (1 - dist);
      // magenta ring
      const ring = Math.exp(-Math.pow((dist - 0.40) * 22, 2));
      r += 217 * ring; g += 70 * ring; b += 239 * ring;
      // cyan glow around ship
      const glow = Math.exp(-dist * dist * 14);
      r += 34 * glow; g += 211 * glow; b += 238 * glow;
      // ship body
      if (inTri(nx, ny)) {
        const core = Math.exp(-dist * dist * 30);
        r = 165 + 90 * core; g = 243; b = 252;
      }
      raw[pos++] = Math.min(255, r); raw[pos++] = Math.min(255, g); raw[pos++] = Math.min(255, b); raw[pos++] = 255;
    }
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0)),
  ]);
}
const base = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res');
const sizes = { 'mipmap-mdpi': 48, 'mipmap-hdpi': 72, 'mipmap-xhdpi': 96, 'mipmap-xxhdpi': 144, 'mipmap-xxxhdpi': 192 };
for (const [dir, size] of Object.entries(sizes)) {
  const d = path.join(base, dir);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'ic_launcher.png'), makePNG(size));
  console.log('wrote', dir, size);
}
