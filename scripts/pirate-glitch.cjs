// pioneer's pirate background, glitched on purpose: the flag's 3 x 3 tile at full brightness
// (the scan's flag-tile.jpg, made 660 px = 330 css px wide, like the front page's darkened
// src/Images/pirate/page.jpg) four repeats tall, cut into torn
// horizontal bands: most darkened for reading, some lifted, some sunk, some slid sideways,
// some smeared into chunky pixels, with now and then a thin bright tear between them.
// Inspired by how Austin's laptop GPU first drew the theme. Everything is baked into one
// picture (no layers over it), so every screen shows the same glitch. Seeded, so it is
// the same every run:
//   node scripts/pirate-glitch.cjs <out.jpg> [seed] [tile.jpg]
// tile.jpg defaults to the scan on Austin's PC (Pictures\\scans\\flag\\flag-tile.jpg).
const sharp = require('sharp');

const out = process.argv[2];
let seed = +(process.argv[3] || 7);
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a, b) => a + Math.floor(rand() * (b - a + 1));
const INK = [30, 13, 12]; // the darkness laid over the fabric

(async () => {
  const src = process.argv[4] || '/mnt/c/Users/monke/Pictures/scans/flag/flag-tile.jpg';
  const { data: tile, info } = await sharp(src).resize(660, 746, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, TH = info.height, H = TH * 4;
  const px = (x, y, c) => tile[(((y % TH) * W) + (((x % W) + W) % W)) * 3 + c];
  const img = Buffer.alloc(W * H * 3);
  const put = (x, y, rgb) => { const i = (y * W + x) * 3; img[i] = rgb[0]; img[i + 1] = rgb[1]; img[i + 2] = rgb[2]; };
  const mix = (v, k, c) => Math.round(v * k + INK[c] * (1 - k));

  for (let y0 = 0; y0 < H;) {
    const h = Math.min(H - y0, pick(16, 220));
    const r = rand();
    // keep: how much of the fabric shows through the darkness
    const band = r < 0.28 ? { k: 0.19 }
      : r < 0.44 ? { k: 0.36 }                                    // lifted
      : r < 0.58 ? { k: 0.05 }                                   // sunk
      : r < 0.78 ? { k: 0.28, dx: pick(20, W - 20) }             // slid
      : { k: 0.31, dx: pick(0, W), block: [10, 12, 20, 22][pick(0, 3)] }; // smeared
    const tint = rand() < 0.25 ? [pick(-10, 6), pick(-6, 12), pick(0, 22)] : [0, 0, 0];
    for (let y = y0; y < y0 + h; y++) {
      for (let x = 0; x < W; x++) {
        let sx = x + (band.dx || 0);
        // the smear: one sample per block, along the row
        if (band.block) sx = Math.floor(sx / band.block) * band.block;
        const sy = band.block ? y0 + Math.floor((y - y0) / 10) * 10 : y;
        put(x, y, [0, 1, 2].map((c) => Math.max(0, Math.min(255, mix(px(sx, sy, c), band.k, c) + tint[c]))));
      }
    }
    // a thin tear at the seam now and then
    if (y0 > 0 && rand() < 0.22) {
      const th = pick(1, 3);
      const from = pick(0, W), len = pick(W / 4, W);
      for (let y = y0; y < Math.min(H, y0 + th); y++) {
        for (let i = 0; i < len; i++) {
          const x = (from + i) % W;
          put(x, y, [0, 1, 2].map((c) => mix(px(x, y, c), 0.75, c) + [26, 14, 14][c]));
        }
      }
    }
    y0 += h;
  }
  await sharp(img, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 78, progressive: true, mozjpeg: true }).toFile(out);
  console.log(`${out}: ${W}x${H}`);
})();
