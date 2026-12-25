// Draws the contour theme's pictures into src/Images/contour (src/themes/contour.css uses them).
// No dependencies; the same seeds always give the same files.
//   node scripts/contour-art.cjs
// Everything is one idea, a map of a hilly place: a height is worked out for every point, and a
// line runs wherever the height passes a whole step (marching squares). A peak is a hill added to
// the field, so the lines swell round it and close into rings, and a drop of oil sits on top.
//   grove-left.svg, grove-right.svg  the two sides of a wide page: tall grain, like tree trunks
//   grove-phone.svg                  one field for an upright screen, streaming round the wheel
//   wheel.svg                        the round hill behind the tapes
//   glow.svg                         a few of the wheel's lines and its peaks, wide and soft: it
//                                    lies on the wheel and brightens with the music
//   ferns.svg                        the forest floor
//   star.svg                         string art for the TV between programs
//   name.svg                         SOFT BOYS CLUB with lines growing round it
//   mark.svg                         the crayon's mark
// Flat strokes and fills only: SVG filters flatten the 3D tapes on some graphics cards.
const fs = require('fs');
const path = require('path');

const out = path.join(__dirname, '../src/Images/contour');
fs.mkdirSync(out, { recursive: true });

const INK = { violet: '#AE93FF', mint: '#74F0B6', pink: '#FF6BA8', amber: '#FFB84D' };
const OIL = { pink: '#FF4FA3', amber: '#FFB000', mint: '#34E0A1', violet: '#6A5CFF', coral: '#FF6A3D', blue: '#3AD0FF' };
const GROUND = '#070A14', CREAM = '#F8EBCF', HOT = '#FFF6DC', NIGHT = '#12081F';
const { hypot, sin, cos, atan2, exp, abs, max, min, round, PI } = Math;

const rng = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const smooth = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const length = (p) => p.reduce((s, a, i) => (i ? s + hypot(a[0] - p[i - 1][0], a[1] - p[i - 1][1]) : 0), 0);
const inks = () => ({ violet: [], mint: [], pink: [], amber: [] });

// ---------- contour lines ----------

// Every line of height field f (a function of x, y) over the box, at each of the levels:
// [{ level, points, closed }]. inside says which squares to look at.
function contours(f, [x0, y0, x1, y1], step, levels, inside = () => true) {
  const nx = Math.ceil((x1 - x0) / step), ny = Math.ceil((y1 - y0) / step), v = [];
  for (let j = 0; j <= ny; j++) { v.push(new Float64Array(nx + 1)); for (let i = 0; i <= nx; i++) v[j][i] = f(x0 + i * step, y0 + j * step); }
  const lines = [];
  for (const level of levels) {
    // each crossed side of a square is a point; each square joins its points in pairs
    const at = new Map(), next = new Map();
    const side = (i, j, down) => {
      const k = `${i},${j},${down}`;
      if (!at.has(k)) {
        const a = v[j][i] - level, b = (down ? v[j + 1][i] : v[j][i + 1]) - level, t = a / (a - b);
        at.set(k, down ? [x0 + i * step, y0 + (j + t) * step] : [x0 + (i + t) * step, y0 + j * step]);
      }
      return k;
    };
    const join = (a, b) => { for (const [p, q] of [[a, b], [b, a]]) next.has(p) ? next.get(p).push(q) : next.set(p, [q]); };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = v[j][i] > level, b = v[j][i + 1] > level, c = v[j + 1][i + 1] > level, d = v[j + 1][i] > level;
      if ((a === b && b === c && c === d) || !inside(x0 + (i + .5) * step, y0 + (j + .5) * step)) continue;
      const e = [];
      if (a !== b) e.push(side(i, j, 0));
      if (b !== c) e.push(side(i + 1, j, 1));
      if (c !== d) e.push(side(i, j + 1, 0));
      if (d !== a) e.push(side(i, j, 1));
      if (e.length === 2) join(e[0], e[1]);
      else if (a) { join(e[0], e[1]); join(e[2], e[3]); } else { join(e[0], e[3]); join(e[1], e[2]); }
    }
    const used = new Set();
    const walk = (start) => {
      const keys = [];
      for (let k = start; k; k = next.get(k).find((q) => !used.has(q))) { used.add(k); keys.push(k); }
      const closed = keys.length > 3 && next.get(start).length === 2 && next.get(keys.at(-1)).includes(start);
      lines.push({ level, points: keys.map((k) => at.get(k)), closed });
    };
    for (const [k, ends] of next) if (ends.length === 1 && !used.has(k)) walk(k);
    for (const k of next.keys()) if (!used.has(k)) walk(k);
  }
  return lines;
}

// from where a hill was put to the actual top of the field there
function peak(f, x, y) {
  for (let step = 6; step > .2; step *= .7) for (let moved = true; moved;) {
    moved = false;
    for (const [a, b] of [[step, 0], [-step, 0], [0, step], [0, -step]]) if (f(x + a, y + b) > f(x, y)) { x += a; y += b; moved = true; }
  }
  return [x, y];
}

// ---------- writing paths ----------

// Whole numbers in half units (the svgs are drawn at twice the size of their view), and every
// curve relative to the last: about half the size of plain decimals.
const S = 2;
function pen() {
  let x = 0, y = 0, d = '', last = '';
  const nums = (list) => list.map((n, i) => (i && n >= 0 ? ` ${n}` : `${n}`)).join('');
  return {
    to(a, b) { x = round(a * S); y = round(b * S); d += `M${x} ${y}`; last = 'M'; return this; },
    curve(...p) {
      const q = []; for (let i = 0; i < p.length; i += 2) q.push(round(p[i] * S) - x, round(p[i + 1] * S) - y);
      const c = p.length === 2 ? 'l' : p.length === 4 ? 'q' : 'c', n = nums(q);
      d += last === c ? (n[0] === '-' ? n : ` ${n}`) : c + n; last = c;
      x += q.at(-2); y += q.at(-1); return this;
    },
    close() { d += 'z'; last = 'z'; return this; },
    toString: () => d,
  };
}

// Ramer-Douglas-Peucker: drop the points that hardly bend the line
function thin(p, eps) {
  if (p.length < 3) return p;
  const a = p[0], b = p.at(-1), L = hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const d = L < 1e-9 ? hypot(p[i][0] - a[0], p[i][1] - a[1]) : abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / L;
    if (d > far) { far = d; at = i; }
  }
  return far < eps ? [a, b] : [...thin(p.slice(0, at + 1), eps).slice(0, -1), ...thin(p.slice(at), eps)];
}
// round curves from midpoint to midpoint, with the kept points as their handles
function smoothPath(points, closed, eps = .7) {
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], o = pen();
  if (closed) {
    const h = points.length >> 1;
    const q = [...thin(points.slice(0, h + 1), eps).slice(0, -1), ...thin([...points.slice(h), points[0]], eps).slice(0, -1)];
    o.to(...mid(q.at(-1), q[0]));
    q.forEach((a, i) => o.curve(...a, ...mid(a, q[(i + 1) % q.length])));
    return `${o.close()}`;
  }
  const q = thin(points, eps);
  o.to(...q[0]);
  if (q.length === 2) return `${o.curve(...q[1])}`;
  for (let i = 1; i < q.length - 1; i++) o.curve(...q[i], ...(i === q.length - 2 ? q.at(-1) : mid(q[i], q[i + 1])));
  return `${o}`;
}

const strokes = (by) => Object.entries(by).filter(([, d]) => d.length).map(([c, d]) => `<path stroke="${INK[c]}" d="${d.join('')}"/>`).join('');
const lines = (by, width, extra = '') => `<g fill="none" stroke-width="${width * S}" stroke-linecap="round" stroke-linejoin="round"${extra}>${strokes(by)}</g>`;
const svg = ([x, y, w, h], body, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${[x, y, w, h].map((n) => n * S).join(' ')}"${extra}>${body}</svg>`;
let total = 0;
const write = (name, s) => { fs.writeFileSync(path.join(out, name), s); total += s.length; console.log(name.padEnd(18), (s.length / 1024).toFixed(1) + ' KB'); };

// ---------- a drop of oil: three flat lumps, no gradient, like the light show's ----------

function lump(r, cx, cy, a, b, n) {
  const o = r() * 2 * PI, p = [];
  for (let i = 0; i < n; i++) { const t = o + i / n * 2 * PI, k = .86 + r() * .24; p.push([cx + cos(t) * a * k, cy + sin(t) * b * k]); }
  const q = (i) => p[(i + n) % n], w = pen().to(...p[0]);
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [q(i - 1), q(i), q(i + 1), q(i + 2)];
    w.curve(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, ...p2);
  }
  return `${w.close()}`;
}
const drop = (r, x, y, rx, ry, [outer, inner]) =>
  `<path fill="${OIL[outer]}" d="${lump(r, x, y, rx, ry, 8)}"/><path fill="${OIL[inner]}" d="${lump(r, x + rx * .14, y - ry * .08, rx * .56, ry * .58, 7)}"/><path fill="${HOT}" d="${lump(r, x - rx * .12, y - ry * .32, rx * .17, ry * .13, 6)}"/>`;

// ---------- the groves: tall grain down each side of a wide page ----------

// x counts from the page's edge. The grain follows axis(y) and reaches half(y) to each side: wide
// at the top like boughs, wide at the bottom like roots, with clear dark between the two groves.
function grove(name, { seed, N, axis, half, hills, flip }) {
  const W = 760, H = 1000, r = rng(seed), ph = [r() * 6, r() * 6, r() * 6];
  const middle = (y) => axis(y) + sin(y / 97 + ph[0]) * 6 + sin(y / 41 + ph[1]) * 1.8;
  const f = (x, y) => {
    let v = N * (x - middle(y)) / half(y) + sin(y / 63 + x / 38 + ph[2]) * .22;
    for (const h of hills) v += h.up * exp(-(((x - h.x) / h.rx) ** 2) - ((y - h.y) / h.ry) ** 2);
    return v;
  };
  const by = inks(), levels = Array.from({ length: 2 * N }, (_, i) => i - N + .5);
  for (const { level, points, closed } of contours(f, [0, 0, W, H], 4, levels)) {
    const n = level - .5, long = length(points);
    if (long < 24) continue;
    // the rings round a peak are warm; the grain runs from violet at the edge to mint outside
    by[closed && long < 520 ? (n & 1 ? 'pink' : 'amber') : n > N * .52 ? 'mint' : n > -N * .1 && n % 5 === 0 ? 'pink' : 'violet'].push(smoothPath(points, closed));
  }
  const drops = hills.filter((h) => h.oil).map((h) => drop(r, ...peak(f, h.x, h.y), ...h.oil)).join('');
  write(name, svg([0, 0, W, H], `<g${flip ? ` transform="matrix(-1 0 0 1 ${W * S} 0)"` : ''}>${lines(by, 1.7)}${drops}</g>`, ' preserveAspectRatio="none"'));
}
grove('grove-left.svg', {
  seed: 11, N: 20,
  axis: (y) => 26 - 70 * smooth(320, 0, y) - 46 * smooth(640, 1000, y),
  half: (y) => 150 + 420 * smooth(430, -60, y) ** 1.6 + 540 * smooth(560, 1060, y) ** 1.8,
  hills: [
    { x: 84, y: 470, rx: 36, ry: 60, up: 13, oil: [13, 26, ['pink', 'amber']] }, { x: 170, y: 176, rx: 46, ry: 36, up: 9, oil: [20, 13, ['mint', 'blue']] },
    { x: 34, y: 290, rx: 24, ry: 38, up: -8 }, { x: 62, y: 700, rx: 34, ry: 44, up: 10, oil: [12, 18, ['violet', 'blue']] },
  ],
});
grove('grove-right.svg', {
  seed: 29, N: 19, flip: true,
  axis: (y) => 18 - 60 * smooth(300, 0, y) - 40 * smooth(680, 1000, y),
  half: (y) => 134 + 450 * smooth(460, -40, y) ** 1.7 + 500 * smooth(600, 1060, y) ** 1.8,
  hills: [
    { x: 66, y: 580, rx: 34, ry: 58, up: 12, oil: [13, 24, ['violet', 'pink']] }, { x: 84, y: 330, rx: 32, ry: 44, up: 11, oil: [12, 17, ['amber', 'coral']] },
    { x: 24, y: 446, rx: 20, ry: 34, up: -7 },
  ],
});

// ---------- the wheel: the hill behind the tapes ----------

const WHEEL = 800, RIM = 378;
{
  const r = rng(77), c = WHEEL / 2, gap = 12.2;
  // peaks: x, y, how wide, how tall, the drop's two oils
  const hills = [
    [250, 178, 34, 30, 'pink', 'amber'], [560, 200, 38, 32, 'mint', 'blue'], [650, 420, 30, 42, 'violet', 'pink'], [158, 400, 30, 44, 'violet', 'mint'],
    [548, 610, 42, 30, 'amber', 'coral'], [272, 618, 38, 32, 'pink', 'violet'], [412, 108, 26, 18, 'coral', 'amber'], [410, 676, 24, 17, 'mint', 'blue'],
    [128, 268, 15, 20, 'amber', 'coral'], [676, 290, 14, 19, 'pink', 'violet'],
  ];
  const f = (x, y) => {
    const t = atan2(y - c, x - c), d = hypot(x - c, y - c), calm = 1 - .75 * smooth(RIM - 90, RIM, d);
    let v = d * (1 + calm * (.035 * sin(3 * t + 1) + .022 * sin(5 * t + 2.2) + .012 * sin(9 * t))) / gap;
    for (const [hx, hy, a, b] of hills) v += (a > 20 ? 10 : 6) * (1 - smooth(RIM - 70, RIM - 8, d)) * exp(-(((x - hx) / (a * 1.5)) ** 2) - ((y - hy) / (b * 1.5)) ** 2);
    return v;
  };
  const top = RIM / gap, by = inks(), glow = inks();
  const order = ['pink', 'amber', 'pink', 'violet', 'violet', 'violet', 'mint', 'violet', 'violet', 'pink'];
  const levels = Array.from({ length: Math.ceil(top) - 3 }, (_, i) => i + 3.5);
  for (const { level, points, closed } of contours(f, [0, 0, WHEEL, WHEEL], 4, levels)) {
    const n = level - .5, long = length(points);
    if (long < 40) continue;
    const ring = long < 420 && hypot(points[0][0] - c, points[0][1] - c) > 90;
    const ink = n > top - 2.2 ? 'mint' : ring ? (n & 1 ? 'amber' : 'pink') : order[n % order.length];
    by[ink].push(smoothPath(points, closed));
    // every fourth line glows, the way a map draws every fifth line thicker
    if (!ring && n % 4 === 2) glow[ink].push(smoothPath(points, closed, 1.6));
  }
  const tops = hills.map(([x, y, a, b, p, q]) => ({ at: peak(f, x, y), rx: a * .62, ry: b * .62, oils: [p, q] }));
  tops.push({ at: [c, c], rx: 26, ry: 24, oils: ['pink', 'amber'] });
  write('wheel.svg', svg([0, 0, WHEEL, WHEEL], lines(by, 1.7) + tops.map((t) => drop(r, ...t.at, t.rx, t.ry, t.oils)).join('')));

  const used = [...new Set(tops.map((t) => t.oils[0]))];
  const halo = used.map((o) => `<radialGradient id="${o}"><stop offset=".2" stop-color="${OIL[o]}" stop-opacity=".75"/><stop offset=".5" stop-color="${OIL[o]}" stop-opacity=".22"/><stop offset="1" stop-color="${OIL[o]}" stop-opacity="0"/></radialGradient>`).join('');
  const lit = tops.map((t) => `<ellipse cx="${round(t.at[0] * S)}" cy="${round(t.at[1] * S)}" rx="${round(t.rx * 3.4 * S)}" ry="${round(t.ry * 3.4 * S)}" fill="url(#${t.oils[0]})"/>`).join('');
  const wide = (w, o) => `<use href="#l" stroke-width="${w * S}" opacity="${o}"/>`;
  write('glow.svg', svg([0, 0, WHEEL, WHEEL], `<defs>${halo}<g id="l" fill="none">${strokes(glow)}</g></defs>${lit}${wide(13, .1)}${wide(7, .16)}${wide(3, .8)}`));
}

// ---------- an upright screen: one field that streams round the wheel ----------

// Height is the stream function of water flowing down past a round stone, so no line ever runs
// into the wheel: they part above it and meet again below. The wheel's middle is at 0, 0.
{
  const r = rng(8), R = RIM + 7, gap = 25, box = [-800, -800, 800, 1160];
  const hills = [
    { x: -330, y: -398, rx: 62, ry: 52, up: 7, oil: [34, 23, ['mint', 'blue']] }, { x: 392, y: 262, rx: 56, ry: 74, up: 8, oil: [26, 38, ['pink', 'violet']] },
    { x: -404, y: 330, rx: 44, ry: 62, up: 7, oil: [22, 33, ['violet', 'blue']] }, { x: 300, y: -560, rx: 60, ry: 48, up: -7 },
    { x: 560, y: -250, rx: 56, ry: 78, up: 8, oil: [24, 36, ['amber', 'coral']] }, { x: -600, y: -60, rx: 54, ry: 80, up: -8 },
    { x: -250, y: 640, rx: 56, ry: 70, up: 7, oil: [24, 32, ['amber', 'coral']] }, { x: 330, y: 700, rx: 60, ry: 76, up: 7, oil: [26, 34, ['mint', 'blue']] },
    { x: -80, y: -640, rx: 54, ry: 44, up: 6, oil: [25, 18, ['coral', 'amber']] },
  ];
  const f = (x, y) => {
    const d2 = max(1, x * x + y * y), d = Math.sqrt(d2), away = smooth(R, R + 130, d);
    let v = x * (1 - R * R / d2) / gap + away * (.9 * sin(y / 118 + x / 260 + 1) + .35 * sin(y / 53 - x / 90));
    for (const h of hills) v += smooth(R, R + 60, d) * h.up * exp(-(((x - h.x) / h.rx) ** 2) - ((y - h.y) / h.ry) ** 2);
    return v;
  };
  const by = inks(), levels = Array.from({ length: 90 }, (_, i) => i - 45 + .5);
  for (const { level, points, closed } of contours(f, box, 7, levels, (x, y) => hypot(x, y) > R + 3)) {
    const n = level - .5, long = length(points), far = abs(level);
    if (long < 60) continue;
    by[closed && long < 900 ? (n & 1 ? 'pink' : 'amber') : far < 5 ? 'mint' : (n + 60) % 6 === 0 ? 'pink' : (n + 60) % 11 === 4 ? 'mint' : 'violet'].push(smoothPath(points, closed, 1.1));
  }
  const drops = hills.filter((h) => h.oil).map((h) => drop(r, ...peak(f, h.x, h.y), ...h.oil)).join('');
  write('grove-phone.svg', svg([box[0], box[1], box[2] - box[0], box[3] - box[1]], lines(by, 2.6) + drops));
}

// ---------- the forest floor: ferns, some still rolled up ----------

function fern(x, y, tall, lean) {
  const n = 40, stem = [];
  let a = -PI / 2 + lean * .2, px = x, py = y;
  for (let i = 0; i <= n; i++) { stem.push([px, py, a]); a += lean * (.014 + .075 * (i / n) ** 2); px += cos(a) * tall / n; py += sin(a) * tall / n; }
  let d = smoothPath(stem.map(([u, v]) => [u, v]), false, .3);
  // leaves in pairs, longest a third of the way up; each is one line out and one back
  for (let i = 7; i < n; i += 1.5) {
    const [qx, qy, qa] = stem[Math.floor(i)], t = i / n, long = tall * .27 * min(1, .25 + (t - .16) * 4.5) * (1 - t) ** .62 + 2;
    for (const s of [-1, 1]) {
      const b = qa + s * (1.25 - t * .3), bow = (o) => [qx + cos(b + s * o) * long * .5, qy + sin(b + s * o) * long * .5];
      d += pen().to(qx, qy).curve(...bow(.12), qx + cos(b - s * .22) * long, qy + sin(b - s * .22) * long).curve(...bow(-.2), qx, qy);
    }
  }
  return d;
}
function rolledUp(x, y, tall, s) {
  const turns = 15.5, R = tall * .2, cx = x + s * tall * .12 - s * R, cy = y - tall + R, p = [[x, y], [x + s * tall * .1, y - tall * .35]];
  for (let t = 0; t < turns; t += .3) { const k = R * (1 - t / turns) ** .8; p.push([cx + s * cos(t) * k, cy - sin(t) * k]); }
  return smoothPath(p, false, .2);
}
{
  const by = inks(), floor = 300;
  for (const [x, tall, lean, c] of [[322, 235, -1, 'mint'], [345, 285, .35, 'mint'], [372, 210, 1.15, 'mint'], [84, 150, -1.1, 'violet'], [108, 205, .5, 'violet'], [614, 190, -.7, 'violet'], [640, 150, 1, 'violet']]) by[c].push(fern(x, floor, tall, lean));
  for (const [x, tall, s, c] of [[250, 104, -1, 'amber'], [228, 66, -1, 'pink'], [448, 120, 1, 'pink'], [470, 72, 1, 'amber'], [186, 92, 1, 'amber'], [566, 84, -1, 'pink']]) by[c].push(rolledUp(x, floor, tall, s));
  write('ferns.svg', svg([0, 0, 740, floor], lines(by, 1.5)));
}

// ---------- string art: the TV's picture between programs ----------
{
  const points = 7, threads = 9, cx = 200, cy = 166, R = 104, by = inks();
  const at = (a, k) => [cx + cos(a) * k, cy + sin(a) * k], thread = (c, a, b) => by[c].push(`${pen().to(...a).curve(...b)}`);
  for (let s = 0; s < points; s++) {
    const a = s / points * 2 * PI - PI / 2, b = a + 2 * PI / points, m = (a + b) / 2;
    for (let i = 1; i <= threads; i++) {
      const t = i / threads;
      thread('pink', at(a, R * t), at(b, R * (1 - t + 1 / threads)));
      thread('mint', at(a + (b - a) * t, R * 1.08), at(m, R * (1.02 - t * .5)));
      thread('mint', at(b - (b - a) * t, R * 1.08), at(m, R * (1.02 - t * .5)));
    }
  }
  write('star.svg', svg([0, 0, 400, 300], `<path fill="${NIGHT}" d="M0 0h800v600H0z"/>${lines(by, 1.3)}<circle cx="${cx * S}" cy="${cy * S}" r="${round(R * 1.08 * S)}" fill="none" stroke="${INK.amber}" stroke-width="4"/>`, ' preserveAspectRatio="xMidYMid slice"'));
}

// ---------- the name ----------

// Righteous (SIL Open Font License, src/fonts/oil/righteous-OFL.txt): the nine letters it needs,
// 250 to the em, as [how far to the next letter, outline].
const LETTERS = {
  S: [153, 'M6-123l0 0q0-10 4-20q4-9 11-17q8-7 17-11q10-4 20-4l0 0l81 0l0 35l-81 0q-3 0-6 1q-4 2-6 4q-2 2-4 6q-1 3-1 6l0 0q0 4 1 7q2 4 4 6q2 2 6 4q3 1 6 1l0 0l36 0q10 0 20 4q10 4 17 11q7 7 11 17q4 10 4 21l0 0q0 10-4 20q-4 9-11 17q-7 7-17 11q-10 4-20 4l0 0l-78 0l0-35l78 0q3 0 6-1q4-2 6-4q2-2 4-6q1-3 1-6l0 0q0-4-1-7q-2-3-4-6q-2-2-6-4q-3-1-6-1l0 0l-36 0q-10 0-20-4q-9-4-17-11q-7-8-11-17q-4-10-4-21z'],
  O: [194, 'M188-87l0 0q0 13-3 24q-4 12-10 22q-5 10-14 18q-8 8-18 14q-10 6-22 10q-11 3-24 3l0 0q-12 0-24-3q-11-4-21-10q-10-6-19-14q-8-8-14-18q-6-10-9-22q-3-11-3-24l0 0q0-12 3-24q3-11 9-21q6-10 14-19q9-8 19-14q10-6 21-9q12-3 24-3l0 0q13 0 24 3q12 3 22 9q10 6 18 14q9 9 14 19q6 10 10 21q3 12 3 24zM153-87l0 0q0-11-4-21q-5-11-12-18q-8-8-18-12q-10-4-22-4l0 0q-11 0-21 4q-11 4-18 12q-8 7-12 18q-4 10-4 21l0 0q0 12 4 22q4 10 12 17q7 8 18 12q10 5 21 5l0 0q12 0 22-5q10-4 18-12q7-7 12-17q4-10 4-22z'],
  F: [141, 'M51-70l0 70l-35 0l0-175l123 0l0 35l-88 0l0 35l53 0l0 35l-53 0z'],
  T: [145, 'M90-140l0 140l-35 0l0-140l-53 0l0-35l140 0l0 35l-52 0z'],
  B: [167, 'M156-52l0 0q0 10-4 20q-4 9-11 17q-7 7-17 11q-9 4-20 4l0 0l-88 0l0-175l88 0q11 0 20 4q10 4 17 11q7 8 11 17q4 10 4 20l0 0q0 5-1 10q-1 6-4 10q-2 5-6 9q-3 4-7 6l0 0q4 3 7 7q4 4 6 8q3 5 4 10q1 6 1 11zM51-70l0 35l53 0q3 0 7-1q3-2 5-4q3-2 4-6q1-3 1-6l0 0q0-4-1-7q-1-3-4-6q-2-2-5-4q-4-1-7-1l0 0l-53 0zM51-140l0 35l53 0q3 0 7-1q3-2 5-4q3-2 4-6q1-3 1-7l0 0q0-3-1-6q-1-4-4-6q-2-2-5-4q-4-1-7-1l0 0l-53 0z'],
  Y: [155, 'M95-55l0 55l-35 0l0-55q-12-3-21-9q-10-7-17-16q-7-9-11-20q-4-10-4-23l0 0l0-52l35 0l0 52q0 8 3 14q3 6 8 11q4 5 11 8q6 2 14 2l0 0q7 0 13-2q7-3 11-8q5-5 8-11q3-6 3-14l0 0l0-52l34 0l0 52q0 13-3 23q-4 11-11 20q-7 9-17 16q-9 6-21 9l0 0z'],
  C: [160, 'M137-48l19 30q-12 11-27 16q-15 6-32 6l0 0q-12 0-24-3q-11-4-21-10q-10-6-19-14q-8-8-14-18q-6-10-9-22q-3-11-3-24l0 0q0-12 3-24q3-11 9-22q6-10 14-18q9-8 19-14q10-6 21-9q12-3 24-3l0 0q17 0 32 5q15 6 27 16l0 0l-19 31q-7-9-18-13q-10-4-22-4l0 0q-11 0-21 4q-11 4-18 12q-8 7-12 18q-4 10-4 21l0 0q0 12 4 22q4 10 12 17q7 8 18 12q10 5 21 5l0 0q12 0 22-5q11-4 18-12l0 0z'],
  L: [141, 'M139-35l0 35l-123 0l0-175l35 0l0 140l88 0z'],
  U: [168, 'M154-175l0 105q0 15-5 27q-6 13-15 23q-10 9-22 15q-13 5-28 5l0 0q-14 0-27-5q-13-6-22-15q-10-10-15-23q-6-12-6-27l0 0l0-105l35 0l0 105q0 7 3 14q3 6 7 11q5 4 12 7q6 3 13 3l0 0q7 0 14-3q6-3 11-7q5-5 8-11q2-7 2-14l0 0l0-105l35 0z'],
};
{
  // the lines are the letters' own outline, drawn ever wider, with dark between
  const rings = [[INK.mint, 114], [GROUND, 104], [INK.amber, 80], [GROUND, 70], [INK.pink, 46], [GROUND, 36]];
  const pad = 78, track = 18, cap = 175;
  let x = pad, d = '';
  for (const ch of 'SOFT BOYS CLUB') {
    if (ch === ' ') { x += 58; continue; }
    d += `<path d="${LETTERS[ch][1]}" transform="translate(${x} ${pad + cap})"/>`;
    x += LETTERS[ch][0] + track;
  }
  const box = [0, 0, x - track + pad - 6, cap + 2 * pad];
  write('name.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}"><defs><g id="a" stroke-linejoin="round">${d}</g></defs><use href="#a" stroke="${GROUND}" stroke-width="150"/>${rings.map(([c, w]) => `<use href="#a" stroke="${c}" stroke-width="${w}"/>`).join('')}<use href="#a" fill="${CREAM}"/></svg>`);
}

// ---------- the crayon's mark: one small hill ----------
{
  const r = rng(3), by = inks();
  [['mint', 44], ['violet', 30]].forEach(([c, k]) => by[c].push(lump(r, 50, 50, k, k, 8)));
  write('mark.svg', svg([0, 0, 100, 100], `<path fill="${GROUND}" d="${lump(rng(3), 50, 50, 48, 48, 8)}"/>` + lines(by, 6) + drop(r, 50, 50, 17, 17, ['pink', 'amber'])));
}
console.log('all of it'.padEnd(18), (total / 1024).toFixed(1) + ' KB');
