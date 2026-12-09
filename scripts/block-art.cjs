// The site's ANSI block art as inline SVG: the "SOFT BOYS CLUB" banner and the microphone.
// Every pixel is a square (exact at any size, unlike block characters in a font), with a
// dithered shadow one pixel down-right like the ▒ shade block. Paste the output into the
// pages (public/join, public/vip, ...) and the flyer:
//   node scripts/block-art.cjs banner
//   node scripts/block-art.cjs mic [class]
const FONT = {
  S: ['.####', '#....', '.###.', '....#', '####.'], O: ['.###.', '#...#', '#...#', '#...#', '.###.'],
  F: ['#####', '#....', '####.', '#....', '#....'], T: ['#####', '..#..', '..#..', '..#..', '..#..'],
  B: ['####.', '#...#', '####.', '#...#', '####.'], Y: ['#...#', '.#.#.', '..#..', '..#..', '..#..'],
  C: ['.####', '#....', '#....', '#....', '.####'], L: ['#....', '#....', '#....', '#....', '#####'],
  U: ['#...#', '#...#', '#...#', '#...#', '.###.'], ' ': ['..', '..', '..', '..', '..'],
};
const MIC = [
  '....#####....',
  '...#.....#...',
  '...#.###.#...',
  '...#.....#...',
  '...#.###.#...',
  '.#.#.....#.#.',
  '.#.#.###.#.#.',
  '.#..#...#..#.',
  '.#...###...#.',
  '..#.......#..',
  '...##...##...',
  '.....###.....',
  '......#......',
  '......#......',
  '...#######...',
];
const STOPS = '<stop offset="0" stop-color="#ffd36e"/><stop offset=".3" stop-color="#ff8fc8"/><stop offset=".55" stop-color="#ff3fa4"/><stop offset=".82" stop-color="#b9a8ff"/><stop offset="1" stop-color="#8fe0ff"/>';

const pathOf = (rows) => {
  let d = '';
  rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === '#') d += `M${x} ${y}h1v1h-1z`; }));
  return d;
};

// id: a prefix so two pieces of art can share a page; vertical: run the sunset top to bottom
function svg(rows, { id, cls, label, vertical }) {
  const W = Math.max(...rows.map((r) => r.length)), H = rows.length;
  const grad = vertical ? `y2="${H}"` : `x2="${W}"`;
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return `<svg class="${cls}" viewBox="0 0 ${W + 0.5} ${H + 0.5}" ${a11y} shape-rendering="crispEdges">
        <defs>
          <linearGradient id="${id}-sunset" ${grad} gradientUnits="userSpaceOnUse">${STOPS}</linearGradient>
          <pattern id="${id}-dither" width=".5" height=".5" patternUnits="userSpaceOnUse"><path d="M0 0h.25v.25H0zM.25 .25h.25v.25H.25z" fill="#ff3fa4"/></pattern>
          <path id="${id}-px" d="${pathOf(rows)}"/>
        </defs>
        <use href="#${id}-px" x=".5" y=".5" fill="url(#${id}-dither)" opacity=".5"/>
        <use href="#${id}-px" class="lit" fill="url(#${id}-sunset)"/>
      </svg>`;
}

function banner() {
  const word = (w) => { const r = ['', '', '', '', '']; for (const c of w) for (let i = 0; i < 5; i++) r[i] += FONT[c][i] + '.'; return r.map((x) => x.slice(0, -1)); };
  const a = word('SOFT BOYS'), b = word('CLUB');
  const off = Math.floor((a[0].length - b[0].length) / 2);
  return svg([...a, '', ...b.map((x) => '.'.repeat(off) + x)], { id: 'banner', cls: 'banner', label: 'Soft Boys Club' });
}
const mic = (cls = 'mic') => svg(MIC, { id: 'mic', cls, vertical: true });

module.exports = { banner, mic, MIC };
if (require.main === module) {
  const [what, cls] = process.argv.slice(2);
  console.log(what === 'mic' ? mic(cls) : banner());
}
