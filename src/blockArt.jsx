import React from 'react';

// The ANSI theme's pixel-block art, the same font, mic and sunset as the backstage pages
// (scripts/block-art.cjs draws theirs; keep the two in step). Every pixel is a square with
// a dithered shadow one pixel down-right, like the ▒ shade block.
const FONT = {
  S: ['.####', '#....', '.###.', '....#', '####.'], O: ['.###.', '#...#', '#...#', '#...#', '.###.'],
  F: ['#####', '#....', '####.', '#....', '#....'], T: ['#####', '..#..', '..#..', '..#..', '..#..'],
  B: ['####.', '#...#', '####.', '#...#', '####.'], Y: ['#...#', '.#.#.', '..#..', '..#..', '..#..'],
  C: ['.####', '#....', '#....', '#....', '.####'], L: ['#....', '#....', '#....', '#....', '#####'],
  U: ['#...#', '#...#', '#...#', '#...#', '.###.'],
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
const STOPS = [['0', '#ffd36e'], ['.3', '#ff8fc8'], ['.55', '#ff3fa4'], ['.82', '#b9a8ff'], ['1', '#8fe0ff']];

const pathOf = (rows) => {
  let d = '';
  rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === '#') d += `M${x} ${y}h1v1h-1z`; }));
  return d;
};

// from, to: where the sunset starts and ends, in pixels of this piece, so a row of letters
// can share one sunset running across all of them
const Block = ({ rows, id, className, from, to, vertical }) => {
  const W = Math.max(...rows.map((r) => r.length));
  const H = rows.length;
  const d = pathOf(rows);
  const line = vertical ? { y1: from, y2: to } : { x1: from, x2: to };
  return (
    <svg className={className} viewBox={`0 0 ${W + 0.5} ${H + 0.5}`} aria-hidden="true" shapeRendering="crispEdges">
      <defs>
        <linearGradient id={`${id}-sunset`} {...line} gradientUnits="userSpaceOnUse">
          {STOPS.map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}
        </linearGradient>
        <pattern id={`${id}-dither`} width=".5" height=".5" patternUnits="userSpaceOnUse">
          <path d="M0 0h.25v.25H0zM.25 .25h.25v.25H.25z" fill="#ff3fa4" />
        </pattern>
      </defs>
      <path d={d} transform="translate(.5 .5)" fill={`url(#${id}-dither)`} opacity=".5" />
      <path d={d} className="lit" fill={`url(#${id}-sunset)`} />
    </svg>
  );
};

// one letter of the banner: index is its place in the row of `count` letters, so the sunset
// runs from the first S to the last B
export const BlockLetter = ({ char, index, count }) => (
  <Block rows={FONT[char]} id={`ansi-${index}`} className="sbc-block-letter" from={-6 * index} to={6 * (count - index) - 1} />
);

export const BlockMic = ({ className }) => (
  <Block rows={MIC} id="ansi-mic" className={className} from={0} to={MIC.length} vertical />
);
