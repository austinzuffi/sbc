// The cartoon on the tape while the radio is loading or has lost the station: a cassette that
// coughs up its tape, gets in a knot, and slurps it back in like spaghetti. Everything is drawn
// here, by code, in our own hand: no picture files. Each frame is drawn anew with a slightly
// shaky pen, so the lines "boil" like a cheap TV cartoon, and there are only 8 frames a second.
//
// All the frames are laid out side by side on one strip of film, and TapeTangle slides the strip
// past a window one frame at a time.

export const FRAME_W = 240;
export const FRAME_H = 50;
export const FPS = 8;
const MID = FRAME_W / 2;
const HOME = 25.5;            // where the middle of the cassette stands
const MOUTH = 12;             // the mouth, below its middle

// the same shaky hand every time
const hand = (seed) => {
  let a = seed * 7919 + 13;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
};
const n = (v) => Math.round(v * 10) / 10;
const at = ([x, y]) => `${n(x)} ${n(y)}`;

// a soft line through points (Catmull-Rom as beziers), or the part of it from point `from` to `to`
const curve = (p, closed, from = 0, to = p.length - (closed ? 0 : 1)) => {
  const get = (i) => (closed ? p[(i + p.length) % p.length] : p[Math.max(0, Math.min(p.length - 1, i))]);
  let d = `M${at(p[from])}`;
  for (let i = from; i < to; i++) {
    const [a, b, c, e] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
    d += `C${at([b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6])} ${at([c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6])} ${at(c)}`;
  }
  return closed ? `${d}z` : d;
};
const path = (cls, d) => `<path class="${cls}" d="${d}"/>`;

// ---------- the tape ----------
// Where the tape lies once all of it is out, from the mouth to its loose end, measured from the
// middle of the frame: a heap on the right, over the cassette's head, a heap on the left, and
// back under its chin into the first heap, where the loose end sticks out.
const KNOT = [
  [0, 38], [8, 46], [24, 46], [39, 38], [42, 24], [33, 17], [27, 28], [38, 43], [56, 46], [70, 35],
  [66, 17], [53, 11], [46, 24], [58, 42], [78, 46], [95, 33], [90, 14], [75, 9], [67, 23], [78, 39],
  [62, 46], [44, 34], [51, 11], [28, 5], [4, 9], [-20, 4], [-42, 9], [-52, 27], [-42, 44], [-29, 40],
  [-36, 20], [-52, 11], [-68, 20], [-71, 38], [-57, 46], [-46, 33], [-60, 8], [-80, 9], [-92, 28],
  [-82, 45], [-64, 40], [-70, 22], [-88, 17], [-103, 33], [-110, 18], [-98, 6],
  [-83, 16], [-76, 34], [-58, 25], [-42, 32], [-26, 43], [4, 44], [32, 34], [47, 17], [62, 26], [66, 41],
  [84, 27], [80, 8], [97, 20], [87, 44], [105, 42], [108, 24], [101, 12], [111, 6],
];

const PIECE = 5;   // points to a piece
const tapePath = ({ out, tip, pull = 0 }, mouth, pen) => {
  const last = Math.max(2, Math.round(out * (KNOT.length - 1)));
  // slurped: the slack goes out of it, along a wavy line from the mouth to the loose end
  const end = tip || KNOT[last];
  const pts = KNOT.slice(0, last + 1).map(([x, y], i) => {
    const u = i / last;
    const sx = mouth[0] + (end[0] - mouth[0]) * u;
    const sy = mouth[1] + (end[1] - mouth[1]) * u + Math.sin(u * 9) * 5 * u;
    const loose = 1 - pull;
    return [
      MID + (x * loose + sx * pull) + pen() * 1.3 * loose + pen() * 0.4,
      Math.max(3, Math.min(47, y * loose + sy * pull + pen() * 1.3 * loose)),
    ];
  });
  pts[0] = [MID + mouth[0], mouth[1]];
  // in pieces, so that where it crosses itself you see which piece is on top
  let s = '';
  for (let i = 0; i < last; i += PIECE) {
    const d = curve(pts, false, i, Math.min(last, i + PIECE));
    s += path('tt-edge', d) + path('tt-tape', d);
  }
  return s;
};

// ---------- the cassette ----------
const ring = (x, y, rx, ry, pen, shake = 0.35) => curve(Array.from({ length: 8 }, (_, i) => {
  const a = (i / 8) * Math.PI * 2;
  return [x + Math.cos(a) * rx + pen() * shake, y + Math.sin(a) * ry + pen() * shake];
}), true);

const line = (pts, pen, shake = 0.4) => curve(pts.map(([x, y]) => [x + pen() * shake, y + pen() * shake]));

// The reels are its eyes. look: where the pupils point, or how the eyes are.
const eye = (x, side, look, pen) => {
  const y = -3;
  if (look === 'shut') return path('tt-line', line([[x + 5 * side, y - 4], [x - 3 * side, y], [x + 5 * side, y + 4]], pen));
  const big = look === 'wide' ? 8.4 : 7;
  let s = path('tt-white', ring(x, y, big, big, pen));
  if (look === 'dizzy') {
    const turn = pen() * 3;
    return s + path('tt-thin', line(Array.from({ length: 12 }, (_, i) => {
      const a = turn + i * 0.95;
      return [x + Math.cos(a) * i * 0.5, y + Math.sin(a) * i * 0.5];
    }), pen, 0.1));
  }
  // the teeth of the reel
  const teeth = [0, 1, 2, 3, 4, 5].map((i) => {
    const a = i * Math.PI / 3 + 0.3;
    return `M${at([x + Math.cos(a) * big, y + Math.sin(a) * big])}L${at([x + Math.cos(a) * (big - 2.2), y + Math.sin(a) * (big - 2.2)])}`;
  }).join('');
  const [px, py] = look === 'wide' ? [0, 0] : look;
  s += path('tt-thin', teeth) + path('tt-ink', ring(x + px * 3, y + py * 3, 1.9, 2.3, pen, 0.2));
  return s;
};

const MOUTHS = {
  smile: (p) => path('tt-line', line([[-5, 11], [0, 13.5], [5, 11]], p)),
  flat: (p) => path('tt-line', line([[-4, 13], [0, 12.4], [4, 13]], p)),
  worry: (p) => path('tt-line', line([[-7, 11.8], [-3.5, 9.8], [0, 12], [3.5, 9.8], [7, 11.8]], p)),
  open: (p) => path('tt-ink', ring(0, 12.5, 6, 4.2, p)),
  pucker: (p) => path('tt-ink', ring(0, 12.5, 2.8, 2.8, p)),
};

const cassette = ({ x = 0, y = 0, tilt = 0, fat = 0, look, mouth }, pen) => {
  const w = 32 + fat * 5;
  const h = 19.5 + fat * 1.5;
  const b = fat * 5;           // cheeks
  const shell = [
    [-w + 3, -h], [0, -h - b / 3], [w - 3, -h], [w, -h + 3], [w + b, 2], [w, h - 3], [w - 3, h],
    [0, h + b / 4], [-w + 3, h], [-w, h - 3], [-w - b, 2], [-w, -h + 3],
  ].map(([px, py]) => [px + pen() * 0.6, py + pen() * 0.5]);
  const box = (l, t, r, bt) => {
    const c = [[l, t], [r, t], [r, bt], [l, bt]].map(([px, py]) => [px + pen() * 0.5, py + pen() * 0.5]);
    return `M${c.map(at).join('L')}z`;
  };
  return `<g transform="translate(${n(MID + x)} ${n(HOME + y)})rotate(${tilt})">`
    + path('tt-shell', curve(shell, true))
    + path('tt-label', box(-w + 5, -h + 3.5, w - 5, 6.5))
    + path('tt-thin', line([[-9, -12.5], [-4, -13], [3, -12.3], [9, -12.8]], pen))
    // the thick part along the bottom, where the tape comes out
    + path('tt-thin', `M${at([-17, h - 0.6])}L${at([-14, 8.6])}L${at([14, 8.6 + pen() * 0.4])}L${at([17, h - 0.6])}`)
    + path('tt-ink', [[-1, 1], [1, 1]].map(([sx]) => ring(sx * (w - 5), h - 5, 0.8, 0.8, pen, 0.1)).join(''))
    + eye(-13, -1, look, pen) + eye(13, 1, look, pen)
    + MOUTHS[mouth](pen)
    + '</g>';
};

// little marks round it: lines of alarm, drops of sweat, a puff
const MARKS = {
  hic: (p) => [[-44, 8, -39, 12], [-47, 20, -41, 21], [44, 8, 39, 12], [47, 20, 41, 21]]
    .map(([a, b, c, d]) => path('tt-line', line([[MID + a, b], [MID + c, d]], p))).join(''),
  puff: (p) => path('tt-line', ring(MID + 45, 36, 4, 3, p)) + path('tt-line', ring(MID + 54, 30, 2.4, 2, p)),
};

// ---------- the story, a frame a row ----------
// tape: how much is out (0..1), pull: how taut, tip: where the loose end is when it's pulled
const L = [-1, 0.2];
const R = [1, 0.2];
export const STORY = [
  { look: L, mouth: 'smile' },
  { look: L, mouth: 'smile', y: -0.5 },
  { look: R, mouth: 'smile' },
  { look: R, mouth: 'flat' },
  { look: 'wide', mouth: 'flat', fat: 0.8, mark: 'hic' },
  { look: 'shut', mouth: 'pucker', fat: 1.2, y: 0.5 },
  { look: 'wide', mouth: 'open', y: -2, tilt: -4, tape: { out: 0.08 }, mark: 'hic' },
  { look: [1, 0.6], mouth: 'open', tilt: -6, x: -2, tape: { out: 0.18 } },
  { look: R, mouth: 'open', tilt: -4, x: -2, tape: { out: 0.3 } },
  { look: [0.6, -0.8], mouth: 'open', tilt: 3, tape: { out: 0.38 } },
  { look: [-0.6, -0.8], mouth: 'open', tilt: 5, x: 1, tape: { out: 0.48 } },
  { look: L, mouth: 'open', tilt: 6, x: 2, tape: { out: 0.66 } },
  { look: [0, 1], mouth: 'open', tilt: 3, tape: { out: 0.8 } },
  { look: 'wide', mouth: 'open', tilt: -3, y: -1, tape: { out: 1 } },
  { look: 'dizzy', mouth: 'worry', tilt: 7, y: -1, tape: { out: 1 } },
  { look: 'dizzy', mouth: 'worry', tilt: 4, tape: { out: 1 } },
  { look: 'dizzy', mouth: 'worry', tilt: 7, y: -1, tape: { out: 1 } },
  { look: 'dizzy', mouth: 'worry', tilt: 4, tape: { out: 1 } },
  { look: L, mouth: 'flat', tilt: 2, tape: { out: 1 } },
  { look: R, mouth: 'flat', tilt: 2, tape: { out: 1 } },
  { look: 'shut', mouth: 'pucker', tape: { out: 0.9, pull: 0.3, tip: [104, 12] } },
  { look: 'shut', mouth: 'pucker', tilt: 4, fat: 0.4, tape: { out: 0.66, pull: 0.65, tip: [100, 22] } },
  { look: 'shut', mouth: 'pucker', tilt: -3, fat: 0.7, tape: { out: 0.4, pull: 0.9, tip: [88, 12] } },
  { look: R, mouth: 'pucker', tilt: 3, fat: 1, tape: { out: 0.25, pull: 1, tip: [68, 32] } },
  { look: R, mouth: 'pucker', tilt: -2, fat: 1.1, tape: { out: 0.16, pull: 1, tip: [46, 8] } },
  { look: 'shut', mouth: 'pucker', fat: 1.3, tape: { out: 0.08, pull: 1, tip: [17, 24] } },
  { look: 'wide', mouth: 'flat', fat: 1.4 },
  { look: 'shut', mouth: 'open', fat: 0.3, y: -1, mark: 'puff' },
  { look: [0.9, -0.5], mouth: 'smile', mark: 'puff' },
  { look: [0.9, -0.5], mouth: 'smile' },
];
export const FRAMES = STORY.length;
// the one that stands still for people who asked for no motion: deep in the knot
export const STILL = 14;

export const drawFrame = (i) => {
  const f = STORY[i];
  const pen = hand(i + 1);
  let s = cassette(f, pen);
  if (f.tape) {
    const a = ((f.tilt || 0) * Math.PI) / 180;
    const down = f.mouth === 'worry' ? MOUTH + 3 : MOUTH;
    s += tapePath(f.tape, [(f.x || 0) - Math.sin(a) * down, HOME + (f.y || 0) + Math.cos(a) * down], pen);
  }
  return f.mark ? s + MARKS[f.mark](pen) : s;
};

// The whole strip, each frame drawn once. warmUp draws them ahead of time, a few whenever the
// browser has nothing to do, so that pressing play on a slow phone doesn't have to wait for it.
const film = [];
const drawNext = () => film.push(`<g transform="translate(${film.length * FRAME_W})">${drawFrame(film.length)}</g>`);
export const drawFilm = () => {
  while (film.length < FRAMES) drawNext();
  return film.join('');
};
export const warmUp = () => {
  if (!window.requestIdleCallback) return undefined;   // Safari: drawn when it's needed
  let id;
  const some = (idle) => {
    while (film.length < FRAMES && idle.timeRemaining() > 4) drawNext();
    if (film.length < FRAMES) id = requestIdleCallback(some);
  };
  id = requestIdleCallback(some);
  return () => cancelIdleCallback(id);
};
