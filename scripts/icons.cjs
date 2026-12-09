// The site's icons, all drawn from the block-art mic (scripts/block-art.cjs): the tab
// icons, the phone home-screen and Windows tile icons, the Cast / lock-screen artwork and
// the link preview. Writes them into public/:
//   node scripts/icons.cjs
// Plain Node, no browser: the art is only squares, so each icon pixel is worked out
// directly (4x4 samples a pixel, so the small sizes stay smooth and the big ones exact).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { MIC } = require('./block-art.cjs');

const OUT = path.join(__dirname, '..', 'public');
const BG = [0x0b, 0x0b, 0x0b];            // the backstage page color
const NEON = [0xff, 0x3f, 0xa4];
const STOPS = [[0, '#ffd36e'], [.3, '#ff8fc8'], [.55, '#ff3fa4'], [.82, '#b9a8ff'], [1, '#8fe0ff']]
  .map(([o, c]) => [o, [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))]);
const H = MIC.length;
const W = MIC[0].length;
const on = (x, y) => y >= 0 && y < H && x >= 0 && x < W && MIC[y][x] === '#';

// the sunset, top to bottom, at art row y
function sunset(y) {
  const t = Math.min(1, Math.max(0, y / H));
  for (let i = 1; i < STOPS.length; i++) {
    const [o1, c1] = STOPS[i];
    const [o0, c0] = STOPS[i - 1];
    if (t <= o1) {
      const k = (t - o0) / (o1 - o0);
      return c0.map((v, j) => v + (c1[j] - v) * k);
    }
  }
  return STOPS[STOPS.length - 1][1];
}

// the color at art point (x, y): a lit pixel, its dithered shadow half a pixel down-right
// (a checker of quarter-pixel cells, at half strength), or nothing
function sample(x, y, shadow) {
  if (on(Math.floor(x), Math.floor(y))) return [...sunset(y), 1];
  if (!shadow) return null;
  const sx = x - .5;
  const sy = y - .5;
  if (on(Math.floor(sx), Math.floor(sy)) && (Math.floor(x * 4) + Math.floor(y * 4)) % 2 === 0) return [...NEON, .5];
  return null;
}

// size: the icon in pixels; scale: icon pixels per art pixel; bg: a solid background or
// none; shadow: off where it would be under a pixel and only blur the mic
function draw(size, scale, bg, shadow = true) {
  const ox = Math.round((size - (W + .5) * scale) / 2);
  const oy = Math.round((size - (H + .5) * scale) / 2);
  const px = Buffer.alloc(size * size * 4);
  const N = 4;
  for (let py = 0; py < size; py++) {
    for (let pxl = 0; pxl < size; pxl++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const c = sample((pxl + (i + .5) / N - ox) / scale, (py + (j + .5) / N - oy) / scale, shadow);
          if (!c) continue;
          r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3];
        }
      }
      a /= N * N; r /= N * N; g /= N * N; b /= N * N;   // premultiplied
      let out;
      if (bg) out = [r + bg[0] * (1 - a), g + bg[1] * (1 - a), b + bg[2] * (1 - a), 1];
      else out = a ? [r / a, g / a, b / a, a] : [0, 0, 0, 0];
      const k = (py * size + pxl) * 4;
      px[k] = Math.round(out[0]); px[k + 1] = Math.round(out[1]); px[k + 2] = Math.round(out[2]); px[k + 3] = Math.round(out[3] * 255);
    }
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

// Safari's pinned tab: one color, the lit pixels only
function maskSvg() {
  let d = '';
  MIC.forEach((r, y) => [...r].forEach((c, x) => { if (c === '#') d += `M${x} ${y}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 0 15 15"><path d="${d}"/></svg>\n`;
}

const write = (name, data) => { fs.writeFileSync(path.join(OUT, name), data); console.log('wrote public/' + name); };

// tab icons: the mic fills the square at a whole number of pixels per art pixel (so it
// stays sharp), see-through around it
const tab = (size) => { const k = Math.max(1, Math.floor(size / 16)); return draw(size, k, null, k >= 2); };
write('favicon-16x16.png', tab(16));
write('favicon-32x32.png', tab(32));
write('favicon.ico', ico([16, 24, 32, 48, 64].map((s) => [s, tab(s)])));
// home screens, the Windows tile, the Cast and lock-screen artwork, link previews: the mic
// on the dark page, with room around it (phones round or cut the corners)
write('apple-touch-icon.png', draw(180, 7, BG));
write('android-chrome-192x192.png', draw(192, 8, BG));
write('android-chrome-256x256.png', draw(256, 10, BG));
write('mstile-150x150.png', draw(150, 6, BG));
write('safari-pinned-tab.svg', maskSvg());
