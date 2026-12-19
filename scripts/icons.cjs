// The site's icons, all drawn from the skull and crossbones on Austin's red flag
// (scripts/flag-art.cjs, traced from a scan of the flag): the tab icons, the phone
// home-screen and Windows tile icons, the Cast / lock-screen artwork and the link preview.
// Writes them into public/:
//   node scripts/icons.cjs
// Plain Node, no browser and no packages: the art is a few closed curves, flattened to
// straight edges and filled even-odd, with 4x4 samples a pixel so the small sizes stay
// smooth. The pixel mic it replaced is still in scripts/block-art.cjs.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { RED, CREAM, FULL, SKULL } = require('./flag-art.cjs');

const OUT = path.join(__dirname, '..', 'public');

// the art's outline as straight edges [x0, y0, x1, y1], curves cut into 12 pieces each
function edges(d) {
  const out = [];
  const t = d.match(/[MCL]|-?[\d.]+/g);
  let i = 0, x = 0, y = 0, sx = 0, sy = 0, cmd = '';
  const num = () => +t[i++];
  const close = () => { if (x !== sx || y !== sy) out.push([x, y, sx, sy]); };
  while (i < t.length) {
    if (/[MCL]/.test(t[i])) cmd = t[i++];
    if (cmd === 'M') { close(); x = sx = num(); y = sy = num(); cmd = 'L'; }
    else if (cmd === 'L') { const nx = num(), ny = num(); out.push([x, y, nx, ny]); x = nx; y = ny; }
    else if (cmd === 'C') {
      const [x1, y1, x2, y2, x3, y3] = [num(), num(), num(), num(), num(), num()];
      let px = x, py = y;
      for (let k = 1; k <= 12; k++) {
        const s = k / 12, u = 1 - s;
        const qx = u * u * u * x + 3 * u * u * s * x1 + 3 * u * s * s * x2 + s * s * s * x3;
        const qy = u * u * u * y + 3 * u * u * s * y1 + 3 * u * s * s * y2 + s * s * s * y3;
        out.push([px, py, qx, qy]); px = qx; py = qy;
      }
      x = x3; y = y3;
    }
  }
  close();
  return out;
}

// how much of each icon pixel the art covers (0..1). fit: the art's height or width,
// whichever is longer, as a share of the icon
function coverage(art, size, fit) {
  const [l, t, r, b] = art.box;
  const scale = (size * fit) / Math.max(r - l, b - t);
  const ox = (size - (r - l) * scale) / 2 - l * scale;
  const oy = (size - (b - t) * scale) / 2 - t * scale;
  const es = edges(art.d).map(([x0, y0, x1, y1]) => [x0 * scale + ox, y0 * scale + oy, x1 * scale + ox, y1 * scale + oy]);
  const N = 4;
  const cov = new Float32Array(size * size);
  for (let row = 0; row < size * N; row++) {
    const sy = (row + .5) / N;
    const xs = [];
    for (const [x0, y0, x1, y1] of es) {
      if ((y0 <= sy) === (y1 <= sy)) continue;
      xs.push(x0 + ((sy - y0) / (y1 - y0)) * (x1 - x0));
    }
    xs.sort((a, b) => a - b);
    const py = Math.floor(row / N);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let col = Math.max(0, Math.ceil(xs[k] * N - .5)); col < size * N && (col + .5) / N < xs[k + 1]; col++) {
        cov[py * size + Math.floor(col / N)] += 1 / (N * N);
      }
    }
  }
  return cov;
}

// cream art on the fabric's red, filling the square; fit as in coverage()
function draw(size, art, fit) {
  const cov = coverage(art, size, fit);
  const px = Buffer.alloc(size * size * 4);
  for (let p = 0; p < size * size; p++) {
    const a = Math.min(1, cov[p]);
    for (let c = 0; c < 3; c++) px[p * 4 + c] = Math.round(CREAM[c] * a + RED[c] * (1 - a));
    px[p * 4 + 3] = 255;
  }
  return png(size, px);
}

function png(size, rgba) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const v of buf) c = crcTable[(c ^ v) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;                // 8-bit RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// an .ico holding PNGs, one per size
function ico(pngs) {
  const head = Buffer.alloc(6);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let offset = 6 + 16 * pngs.length;
  const dir = pngs.map(([size, data]) => {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size; e[1] = size >= 256 ? 0 : size;
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8); e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([head, ...dir, ...pngs.map(([, d]) => d)]);
}

// Safari's pinned tab: one color, the whole skull and crossbones
function maskSvg() {
  const [l, t, r, b] = FULL.box;
  const s = Math.max(r - l, b - t);
  const vb = [(l + r - s) / 2, (t + b - s) / 2, s, s].map((v) => Math.round(v)).join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"><path fill-rule="evenodd" d="${FULL.d}"/></svg>\n`;
}

const write = (name, data) => { fs.writeFileSync(path.join(OUT, name), data); console.log('wrote public/' + name); };

// tab icons: below 32 px the crossbones run together, so the smallest are the skull alone
const tab = (size) => (size < 32 ? draw(size, SKULL, .86) : draw(size, FULL, .88));
write('favicon-16x16.png', tab(16));
write('favicon-32x32.png', tab(32));
write('favicon.ico', ico([16, 24, 32, 48, 64].map((s) => [s, tab(s)])));
// home screens, the Windows tile, the Cast and lock-screen artwork, link previews: with
// room around the art, since phones round or cut the corners
write('apple-touch-icon.png', draw(180, FULL, .74));
write('android-chrome-192x192.png', draw(192, FULL, .74));
write('android-chrome-256x256.png', draw(256, FULL, .74));
write('mstile-150x150.png', draw(150, FULL, .74));
write('safari-pinned-tab.svg', maskSvg());
