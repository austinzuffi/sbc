// Draws the oil theme's pictures into src/Images/oil (src/themes/oil.css uses them).
// No dependencies; the same seed always gives the same file.
//   node scripts/oil-art.cjs [seed]
// slide-a.svg is a crowded glass, as in a projector at a liquid light show: drops of six oils
// pushed up against each other. Where two of one color touch they run together; where two
// colors touch, a thin dark line of water stays between. slide-b.svg is a second glass
// that stands over it: clear bubbles, and dark drops that blot out part of the crowd,
// so there is always some black to rest on. drop.svg is the crayon's mark.
// Flat shapes only: SVG filters flatten the 3D tapes on some graphics cards.
//
// The drop in the middle of the glass gets no beads: over its glint they looked like a smiling
// face, right under the tape pile. pioneer/_theme in softboys-club has copies of both slides
// (oil-a.svg and oil-b.svg), so copy them again if this changes.
const fs = require('fs');
const path = require('path');

const out = path.join(__dirname, '../src/Images/oil');
fs.mkdirSync(out, { recursive: true });
const rng = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const OIL = { pink: '#FF4FA3', amber: '#FFB000', mint: '#34E0A1', violet: '#6A5CFF', coral: '#FF6A3D', blue: '#3AD0FF' };
const HOT = '#FFF6DC', GLASS = '#12081F';
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
const smax = (a, b, k) => -smin(-a, -b, k);

// marching squares: closed loops where f < 0
function loops(f, x0, y0, x1, y1, s) {
  const nx = Math.round((x1 - x0) / s), ny = Math.round((y1 - y0) / s), v = new Float64Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) v[j * (nx + 1) + i] = (i === 0 || j === 0 || i === nx || j === ny) ? 1 : f(x0 + i * s, y0 + j * s);
  const at = (i, j) => v[j * (nx + 1) + i], next = new Map(), pos = new Map();
  const H = (i, j) => { const k = `h${i},${j}`, a = at(i, j), b = at(i + 1, j); pos.set(k, [x0 + (i + a / (a - b)) * s, y0 + j * s]); return k; };
  const V = (i, j) => { const k = `v${i},${j}`, a = at(i, j), b = at(i, j + 1); pos.set(k, [x0 + i * s, y0 + (j + a / (a - b)) * s]); return k; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = (at(i, j) < 0) | (at(i + 1, j) < 0) << 1 | (at(i + 1, j + 1) < 0) << 2 | (at(i, j + 1) < 0) << 3;
    if (!c || c === 15) continue;
    const T = () => H(i, j), B = () => H(i, j + 1), L = () => V(i, j), R = () => V(i + 1, j), e = (a, b) => next.set(a, b);
    ({ 1: () => e(L(), T()), 2: () => e(T(), R()), 3: () => e(L(), R()), 4: () => e(R(), B()), 5: () => { e(L(), T()); e(R(), B()); }, 6: () => e(T(), B()), 7: () => e(L(), B()),
      8: () => e(B(), L()), 9: () => e(B(), T()), 10: () => { e(T(), R()); e(B(), L()); }, 11: () => e(B(), R()), 12: () => e(R(), L()), 13: () => e(R(), T()), 14: () => e(T(), L()) })[c]();
  }
  const res = [];
  while (next.size) { let k = next.keys().next().value; const p = []; while (next.has(k)) { p.push(pos.get(k)); const n = next.get(k); next.delete(k); k = n; } res.push(p); }
  return res;
}
const area = (p) => { let a = 0; p.forEach((q, i) => { const r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; }); return Math.abs(a / 2); };
// evenly spaced points round the loop, more of them where the loop is long
function even(p, per = 40, lo = 8) {
  const n = p.length, L = [0]; for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; L.push(L[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const T = L[n], k = Math.max(lo, Math.round(T / per)), q = [];
  for (let j = 0, i = 0; j < k; j++) { const t = j / k * T; while (L[i + 1] < t) i++; const f = (t - L[i]) / (L[i + 1] - L[i] || 1), a = p[i], b = p[(i + 1) % n]; q.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); }
  return q;
}
const n0 = (x) => String(Math.round(x));
function curve(p) {
  const m = p.map((a, i) => { const b = p[(i + 1) % p.length]; return [Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2)]; });
  let [cx, cy] = m[p.length - 1], d = `M${cx} ${cy}q`;
  p.forEach((a, i) => { const s = [a[0] - cx, a[1] - cy, m[i][0] - cx, m[i][1] - cy].map(n0); d += (i ? ' ' : '') + s.join(' '); [cx, cy] = m[i]; });
  return (d + 'z').replace(/ -/g, '-');
}
function lump(r, cx, cy, R, wob, k = 8) {
  const a0 = r() * 6.28, p = []; for (let i = 0; i < k; i++) { const a = a0 + i / k * 6.283, q = R * (1.12 + (r() - .5) * 2 * wob); p.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q]); }
  return curve(p);
}
const pal = Object.keys(OIL);
const second = { pink: ['violet', 'amber', 'coral'], amber: ['coral', 'pink', 'mint'], mint: ['blue', 'amber', 'violet'], violet: ['pink', 'blue', 'mint'], coral: ['amber', 'pink'], blue: ['mint', 'violet', 'pink'] };

function slideA(seed, S = 2000) {
  const r = rng(seed), C = S / 2, sites = [];
  const weights = ['pink', 'pink', 'pink', 'violet', 'violet', 'violet', 'mint', 'mint', 'amber', 'amber', 'coral', 'blue'];
  for (const [n, a, b, over] of [[5, 215, 290, .96], [10, 130, 180, .9], [26, 70, 110, .93], [70, 34, 58, .95], [120, 9, 22, 1.04]])
    for (let i = 0, t = 0; i < n && t < 9000; t++) {
      const R = a + r() * (b - a), ang = r() * 6.283, d = Math.sqrt(r()) * (C + R * .45), x = C + Math.cos(ang) * d, y = C + Math.sin(ang) * d;
      if (sites.some((s) => Math.hypot(s.x - x, s.y - y) < (s.R + R) * over)) continue;
      const near = sites.filter((s) => s.R > 60 && Math.hypot(s.x - x, s.y - y) < s.R + R + 90).map((s) => s.c);
      let c; for (let k = 0; k < 9; k++) { c = weights[r() * weights.length | 0]; if (!near.includes(c) || (R < 60 && r() < .3)) break; }
      sites.push({ x, y, R, c }); i++;
    }
  const ph = [...Array(8)].map(() => r() * 6.28);
  const wx = (x, y) => 46 * Math.sin(y / 118 + ph[0] + 1.3 * Math.sin(x / 190 + ph[1])) + 15 * Math.sin(y / 47 + x / 61 + ph[2]);
  const wy = (x, y) => 46 * Math.sin(x / 131 + ph[3] + 1.3 * Math.sin(y / 170 + ph[4])) + 15 * Math.sin(x / 53 - y / 58 + ph[5]);
  const sd = (c, x, y) => { let d = 1e9; for (const s of sites) if (s.c === c) d = smin(d, Math.hypot(x - s.x, y - s.y) - s.R, 46); return d; };
  let o = '';
  const all = (X, Y) => { const x = X + wx(X, Y), y = Y + wy(X, Y); return Object.fromEntries(pal.map((c) => [c, sd(c, x, y)])); };
  const cache = new Map(), get = (x, y) => { const k = x + '_' + y; let v = cache.get(k); if (!v) cache.set(k, v = all(x, y)); return v; };
  for (const c of pal) {
    const f = (x, y) => { const v = get(x, y); let m = 1e9; for (const k of pal) if (k !== c) m = Math.min(m, v[k]); return smax(v[c], v[c] - m + 13, 26); };
    const L = loops(f, -80, -80, S + 80, S + 80, 10).filter((p) => area(p) > 120);
    o += `<path fill="${OIL[c]}" fill-rule="evenodd" d="${L.map((p) => curve(even(p))).join('')}"/>`;
  }
  // what sits inside the drops: a second oil off to one side, a few beads of water, a hot spot
  const inner = Object.fromEntries(pal.map((c) => [c, []])), beads = [], hots = [];
  for (const s of sites) {
    let x = s.x, y = s.y; for (let i = 0; i < 6; i++) { const X = s.x - wx(x, y), Y = s.y - wy(x, y); x = X; y = Y; }
    if (Math.hypot(x - C, y - C) > C + 120) continue;
    const middle = Math.hypot(x - C, y - C) < 150;
    const a = r() * 6.283, R = s.R, P = (t, d) => [x + Math.cos(t) * R * d, y + Math.sin(t) * R * d];
    if (R > 28 && r() < .85) {
      // two or three drops that have run together, hugging one side
      const k = R > 60 ? 2 + (r() * 2 | 0) : 1, parts = []; let t = a;
      for (let i = 0; i < k; i++) { parts.push([...P(t, k > 1 ? .38 : .2), R * (k > 1 ? .2 + r() * .17 : .3 + r() * .18)]); t += .75 + r() * .5; }
      const c = second[s.c][r() * second[s.c].length | 0], g = (u, v) => { let d = 1e9; for (const p of parts) d = smin(d, Math.hypot(u - p[0] + 4 * Math.sin(v / 17), v - p[1]) - p[2], R * .3); return d; };
      const st = Math.max(3, R / 22); for (const p of loops(g, x - R, y - R, x + R, y + R, st)) inner[c].push(curve(even(p, Math.max(14, R / 4.6))));
      if (R > 150) { const c2 = second[c].find((q) => q !== s.c) || 'amber', q = parts[0]; inner[c2].push(lump(r, q[0], q[1], q[2] * .5, .16, 8)); }
    }
    // the lamp's glint: a short bent streak near the rim
    if (R > 40) { const w = .16 + r() * .16, d = .72; let t = a + 2.6; const wet = (q) => { const [u, v] = P(q, .84), m = get(Math.round(u), Math.round(v)); return m[s.c] < -7 && pal.every((k) => k === s.c || m[s.c] < m[k] - 24); };
      let i = 0; while (i < 24 && !(wet(t - w) && wet(t) && wet(t + w))) { t += .26; i++; } if (i === 24) continue; const [x1, y1] = P(t - w, d), [x2, y2] = P(t + w, d), [mx, my] = P(t, d + .1), [nx, ny] = P(t, d + .02); hots.push(`M${n0(x1)} ${n0(y1)}Q${n0(mx)} ${n0(my)} ${n0(x2)} ${n0(y2)}Q${n0(nx)} ${n0(ny)} ${n0(x1)} ${n0(y1)}z`); }
    if (R > 100) for (let i = 0, n = 4 + r() * 8 | 0, t = a - 1.1; i < n; i++) { t -= .13 + r() * .24; const rr = 4 + r() * r() * 22, d = .66 + r() * .12; const [u, v] = P(t, d), m = get(Math.round(u), Math.round(v)); if (m[s.c] < -rr - 8) { const bead = lump(r, u, v, rr, .08, 7); if (!middle) beads.push(bead); } }
    else if (R < 24 && r() < .3) hots.push(lump(r, x, y, R * .3, .12, 6));
  }
  for (const c in inner) if (inner[c].length) o += `<path fill="${OIL[c]}" d="${inner[c].join('')}"/>`;
  o += `<path fill="${GLASS}" opacity=".85" d="${beads.join('')}"/><path fill="${HOT}" opacity=".9" d="${hots.join('')}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="130 130 ${S - 260} ${S - 260}">${o}</svg>`;
}
function slideB(seed, S = 2000) {
  const r = rng(seed), dark = [], clear = [], rim = [], placed = [];
  const ph = [r() * 6, r() * 6, r() * 6];
  for (const [n, a, b] of [[8, 130, 250], [10, 50, 110], [40, 9, 30]]) for (let i = 0, t = 0; i < n && t < 4000; t++) {
    const R = a + r() * (b - a), an = r() * 6.283, d = Math.sqrt(r()) * 1000, x = 1000 + Math.cos(an) * d, y = 1000 + Math.sin(an) * d;
    if (placed.some((p) => Math.hypot(p[0] - x, p[1] - y) < (p[2] + R) * 1.12)) continue; placed.push([x, y, R]);
    if (R > 130 && i % 2 === 0) {
      const f = (u, v) => { u += 40 * Math.sin(v / 90 + ph[0]); v += 40 * Math.sin(u / 110 + ph[1]); return smin(smin(Math.hypot(u - x, v - y) - R, Math.hypot(u - x - R * 1.1, v - y - R * .5) - R * .45, 90), Math.hypot(u - x + R * .8, v - y - R) - R * .3, 90); };
      for (const p of loops(f, x - R * 2.4, y - R * 2.4, x + R * 2.4, y + R * 2.4, 12)) dark.push(curve(even(p, 60)));
    } else { const p = lump(r, x, y, R, R > 100 ? .1 : .07, R > 100 ? 11 : 7); clear.push(p); if (R > 40) rim.push(p); }
    i++;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="130 130 1740 1740"><path fill="${GLASS}" opacity=".82" d="${dark.join('')}"/><path fill="#BFA8FF" opacity=".13" d="${clear.join('')}"/><path fill="none" stroke="${HOT}" stroke-width="2.4" opacity=".5" d="${rim.join('')}"/></svg>`;
}
const w = (n, s) => { fs.writeFileSync(path.join(out, n), s); console.log(n, (s.length / 1024).toFixed(1) + ' KB'); };
const seed = +(process.argv[2] || 7);
w('slide-a.svg', slideA(seed)); w('slide-b.svg', slideB(seed + 30));
{ const r = rng(5); w('drop.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="${GLASS}" d="${lump(r, 50, 50, 42, .1, 9)}"/><path fill="${OIL.pink}" d="${lump(r, 50, 50, 34, .13, 9)}"/><path fill="${OIL.amber}" d="${lump(r, 56, 55, 17, .15, 8)}"/><path fill="${HOT}" d="${lump(r, 51, 50, 6, .15, 7)}"/></svg>`); }
