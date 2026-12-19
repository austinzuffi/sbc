// The skull and crossbones from Austin's flag (flag-art.cjs) as 64 columns x 30 rows of
// half blocks, for the pirate TV (src/Components/TapeFlag.component.jsx). Prints the rows
// to paste into SKULL there. Uses sharp (already installed under wrangler):
//   node scripts/ansi-flag.cjs
const sharp = require('sharp');
const { FULL } = require('./flag-art.cjs');

const COLS = 64, ROWS = 30, H = ROWS * 2;
// a column is .62em wide and a half row .5em tall: draw in half-row units, then squash
const PW = (COLS * 0.62) / 0.5;
const [l, t, r, b] = FULL.box;
const skullH = H - 8;
const s = skullH / (b - t);
const x0 = (PW - (r - l) * s) / 2, y0 = H - skullH - 3;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(PW * 10)}" height="${H * 10}" viewBox="0 0 ${PW} ${H}">
<rect width="100%" height="100%" fill="black"/>
<path fill="white" fill-rule="evenodd" transform="translate(${x0} ${y0}) scale(${s}) translate(${-l} ${-t})" d="${FULL.d}"/></svg>`;

sharp(Buffer.from(svg)).resize(COLS, H, { fit: 'fill', kernel: 'lanczos3' }).greyscale().raw().toBuffer()
  .then((data) => {
    const on = (x, y) => data[y * COLS + x] > 110;
    for (let row = 0; row < ROWS; row++) {
      let line = '';
      for (let x = 0; x < COLS; x++) {
        const top = on(x, row * 2), bottom = on(x, row * 2 + 1);
        line += top && bottom ? '█' : top ? '▀' : bottom ? '▄' : ' ';
      }
      console.log(`  ${JSON.stringify(line.replace(/\s+$/, ''))},`);
    }
  });
