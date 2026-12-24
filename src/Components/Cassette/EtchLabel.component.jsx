import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import styled, { css, keyframes } from 'styled-components';

// The words on a tape in the radio, as on an Etch A Sketch (the tape itself is the toy: see
// Cassette's ShellScreen): drawn by a computer turning the knobs, in one line that never lifts. Letters are joined by the lines
// the pen travels along, and where it goes back over a line nothing new appears, like on the
// real toy. When a tape goes in the line is drawn at an even speed; when the words change the
// screen is shaken clean and drawn again.

// ---------- the letters ----------
// Each letter is drawn on a grid 6 high (y goes up from the baseline): polylines split by |,
// points "x,y". w is the letter's width. Anything not here is drawn as a small box.
const W = 4;
const GLYPHS = {
  A: [W, '0,0 0,4 2,6 4,4 4,0|0,3 4,3'],
  B: [W, '0,0 0,6 3,6 4,5 4,4 3,3 0,3|3,3 4,2 4,1 3,0 0,0'],
  C: [W, '4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5'],
  D: [W, '0,0 0,6 3,6 4,5 4,1 3,0 0,0'],
  E: [W, '4,0 0,0 0,6 4,6|0,3 3,3'],
  F: [W, '0,0 0,6 4,6|0,3 3,3'],
  G: [W, '4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1 4,3 2,3'],
  H: [W, '0,0 0,6|4,0 4,6|0,3 4,3'],
  I: [2, '0,0 2,0|1,0 1,6|0,6 2,6'],
  J: [W, '0,1 1,0 3,0 4,1 4,6'],
  K: [W, '0,0 0,6|4,6 1,3 0,2|1,3 4,0'],
  L: [W, '0,6 0,0 4,0'],
  M: [5, '0,0 0,6 2.5,3 5,6 5,0'],
  N: [W, '0,0 0,6 4,0 4,6'],
  O: [W, '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0'],
  P: [W, '0,0 0,6 3,6 4,5 4,4 3,3 0,3'],
  Q: [W, '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0|2,2 4,0'],
  R: [W, '0,0 0,6 3,6 4,5 4,4 3,3 0,3|2,3 4,0'],
  S: [W, '0,1 1,0 3,0 4,1 4,2 3,3 1,3 0,4 0,5 1,6 3,6 4,5'],
  T: [W, '0,6 4,6|2,6 2,0'],
  U: [W, '0,6 0,1 1,0 3,0 4,1 4,6'],
  V: [W, '0,6 2,0 4,6'],
  W: [5, '0,6 1,0 2.5,4 4,0 5,6'],
  X: [W, '0,0 2,3 4,6|0,6 2,3 4,0'],
  Y: [W, '0,6 2,3 4,6|2,3 2,0'],
  Z: [W, '0,6 4,6 0,0 4,0'],
  0: [3, '1,0 0,1 0,5 1,6 2,6 3,5 3,1 2,0 1,0'],
  1: [3, '0,5 1.5,6 1.5,0|0,0 3,0'],
  2: [W, '0,5 1,6 3,6 4,5 4,4 0,0 4,0'],
  3: [W, '0,5 1,6 3,6 4,5 4,4 3,3 1,3|3,3 4,2 4,1 3,0 1,0 0,1'],
  4: [W, '3,0 3,6 0,2 4,2'],
  5: [W, '4,6 0,6 0,3 3,3 4,2 4,1 3,0 1,0 0,1'],
  6: [W, '4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1 4,2 3,3 0,3'],
  7: [W, '0,6 4,6 1,0'],
  8: [W, '1,3 0,4 0,5 1,6 3,6 4,5 4,4 3,3 1,3 0,2 0,1 1,0 3,0 4,1 4,2 3,3'],
  9: [W, '4,3 1,3 0,4 0,5 1,6 3,6 4,5 4,1 3,0 1,0 0,1'],
  "'": [1, '0.5,6 0.5,4.5'],
  '"': [2, '0,6 0,4.5|1.5,6 1.5,4.5'],
  '&': [W, '4,0 1,4 1,5 1.5,6 2.5,6 3,5 3,4 0,2 0,1 1,0 2,0 4,2'],
  '/': [3, '0,0 3,6'],
  '-': [3, '0,3 3,3'],
  '+': [3, '0,3 1.5,3 3,3|1.5,1.5 1.5,3 1.5,4.5'],
  '.': [1, '0,0 0.8,0 0.8,0.8 0,0.8 0,0'],
  ',': [1, '0.8,0.8 0.8,0 0,-1'],
  ':': [1, '0,0.5 0.8,0.5 0.8,1.3 0,1.3 0,0.5|0,4 0.8,4 0.8,4.8 0,4.8 0,4'],
  '!': [1, '0.5,6 0.5,2|0.5,0.8 0.5,0'],
  '?': [W, '0,5 1,6 3,6 4,5 4,4 2,3 2,2|2,0.8 2,0'],
  '(': [2, '2,6 0.5,4.5 0.5,1.5 2,0'],
  ')': [2, '0,6 1.5,4.5 1.5,1.5 0,0'],
  '[': [2, '2,6 0,6 0,0 2,0'],
  ']': [2, '0,6 2,6 2,0 0,0'],
  '#': [W, '1,0 1,6|3,0 3,6|0,2 1,2 3,2 4,2|0,4 1,4 3,4 4,4'],
  '?box': [3, '0,0 3,0 3,6 0,6 0,0'],
};
GLYPHS['’'] = GLYPHS["'"];
GLYPHS['‘'] = GLYPHS["'"];
const SPACE = 5;      // a space between words
const TRACK = 2;      // between letters
const CAP = 6;        // letter height
const LEAD = 4;       // between lines
const DIP = 1.4;      // between words the pen dips this far under the baseline, so words read apart

const key = (p) => `${p[0]},${p[1]}`;

// One letter as a single walk over its lines, from its bottom-left corner to its bottom-right.
// Going back over a line draws nothing new, so the walk can retrace freely; separate parts of a
// letter (the two dots of a colon) get a joining line, as the pen can't lift.
const glyphWalk = (() => {
  const cache = {};
  return (ch) => {
    if (cache[ch]) return cache[ch];
    const [w, spec] = GLYPHS[ch] || GLYPHS['?box'];
    const lines = spec.split('|').map((pl) => pl.trim().split(/\s+/).map((pt) => pt.split(',').map(Number)));
    let segs = [];
    lines.forEach((pl) => { for (let i = 1; i < pl.length; i++) segs.push([pl[i - 1], pl[i]]); });
    // split a line wherever another line's corner sits on it, so they join there
    const pts = [];
    const seen = new Set();
    segs.flat().forEach((p) => { if (!seen.has(key(p))) { seen.add(key(p)); pts.push(p); } });
    const onSeg = (p, a, b) => {
      const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
      if (Math.abs(cross) > 1e-6) return false;
      const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2);
      return t > 1e-6 && t < 1 - 1e-6;
    };
    let changed = true;
    while (changed) {
      changed = false;
      const next = [];
      for (const [a, b] of segs) {
        const mid = pts.find((p) => onSeg(p, a, b));
        if (mid) { next.push([a, mid], [mid, b]); changed = true; } else next.push([a, b]);
      }
      segs = next;
    }
    const adj = {};
    const point = {};
    segs.forEach(([a, b]) => {
      const ka = key(a); const kb = key(b);
      if (ka === kb) return;
      point[ka] = a; point[kb] = b;
      (adj[ka] = adj[ka] || new Set()).add(kb);
      (adj[kb] = adj[kb] || new Set()).add(ka);
    });
    // the connected parts, left to right
    const comps = [];
    const placed = new Set();
    Object.keys(adj).forEach((k) => {
      if (placed.has(k)) return;
      const comp = [];
      const stack = [k];
      placed.add(k);
      while (stack.length) {
        const v = stack.pop();
        comp.push(v);
        adj[v].forEach((u) => { if (!placed.has(u)) { placed.add(u); stack.push(u); } });
      }
      comps.push(comp);
    });
    const low = (comp, right) => comp.map((k) => point[k]).sort((p, q) => (p[1] - q[1]) || (right ? q[0] - p[0] : p[0] - q[0]))[0];
    comps.sort((c1, c2) => Math.min(...c1.map((k) => point[k][0])) - Math.min(...c2.map((k) => point[k][0])));
    // shortest way between two corners along the letter's lines
    const route = (from, to) => {
      const prev = { [from]: null };
      const queue = [from];
      while (queue.length) {
        const v = queue.shift();
        if (v === to) break;
        adj[v].forEach((u) => { if (!(u in prev)) { prev[u] = v; queue.push(u); } });
      }
      const path = [];
      for (let v = to; v !== null && v !== undefined; v = prev[v]) path.unshift(v);
      return path;
    };
    const walk = [];
    comps.forEach((comp, ci) => {
      const start = key(low(comp, false));
      const used = new Set();
      const visit = (v) => {
        walk.push(point[v]);
        adj[v].forEach((u) => {
          const e = v < u ? `${v}|${u}` : `${u}|${v}`;
          if (used.has(e)) return;
          used.add(e);
          visit(u);
          walk.push(point[v]);
        });
      };
      visit(start);
      // the last part ends at its bottom-right corner, where the pen leaves for the next letter
      if (ci === comps.length - 1) {
        const end = key(low(comp, true));
        route(start, end).slice(1).forEach((k) => walk.push(point[k]));
      }
    });
    cache[ch] = { w, walk };
    return cache[ch];
  };
})();

// letters the font has; accents are dropped, lowercase drawn as capitals, and an apostrophe
// before a number goes ('90s is drawn 90s: on its own it reads as a stray line), and a dash is
// a space (LO-FI is drawn LO FI: the dashes were clutter)
const clean = (text) => (text || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/['‘’](?=\d)/g, '')
  .replace(/[-‐‑‒–—]/g, ' ')
  .toUpperCase().replace(/\s+/g, ' ').trim();

const wordWidth = (word) => [...word].reduce((sum, ch, i) => sum + glyphWalk(ch).w + (i ? TRACK : 0), 0);

// words into lines, no line wider than max (a long word gets a line of its own)
const wrap = (words, max) => {
  const lines = [];
  let line = [];
  let width = 0;
  words.forEach((word) => {
    const ww = wordWidth(word);
    const add = line.length ? SPACE + ww : ww;
    if (line.length && width + add > max) { lines.push(line); line = [word]; width = ww; } else { line.push(word); width += add; }
  });
  if (line.length) lines.push(line);
  return lines;
};

// The whole label as one path in a box boxW x boxH: as big as it fits, on up to 3 lines.
export const etchPath = (text, boxW, boxH) => {
  const words = clean(text).split(' ').filter(Boolean);
  if (!words.length) return { d: '', length: 0 };
  let best = null;
  const total = wordWidth(words.join(' ')) + SPACE * 0;
  for (let n = 1; n <= 3; n++) {
    // the narrowest width that still fits in n lines
    let lo = Math.max(...words.map(wordWidth));
    let hi = total + SPACE * words.length;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (wrap(words, mid).length <= n) hi = mid; else lo = mid;
    }
    const lines = wrap(words, hi);
    const widest = Math.max(...lines.map((l) => wordWidth(l.join(' ')) + SPACE * (l.length - 1) - (l.length - 1) * 0));
    const lineWidths = lines.map((l) => l.reduce((s, w, i) => s + wordWidth(w) + (i ? SPACE : 0), 0));
    const tall = lines.length * CAP + (lines.length - 1) * LEAD + DIP;
    const scale = Math.min(boxW / Math.max(...lineWidths, widest), boxH / tall);
    if (!best || scale > best.scale + 1e-9) best = { scale, lines, lineWidths, tall };
  }
  const { scale, lines, lineWidths, tall } = best;
  const s = scale * 0.92;   // a little margin inside the screen
  const top = (boxH - tall * s) / 2;
  const pts = [];
  const at = (x, y, baseY, left) => [left + x * s, baseY - y * s];
  lines.forEach((line, li) => {
    const left = (boxW - lineWidths[li] * s) / 2;
    const baseY = top + (CAP + li * (CAP + LEAD)) * s;
    // from the end of the line before: down into the gap between the lines, across, and down
    if (li > 0) {
      const last = pts[pts.length - 1];
      const gapY = baseY - (CAP + LEAD / 2) * s;
      const first = glyphWalk(line[0][0]).walk[0];
      const start = at(first[0], first[1], baseY, left);
      pts.push([last[0], gapY], [start[0], gapY]);
    }
    let x = 0;
    line.forEach((word, wi) => {
      if (wi) {
        // across the space under the baseline: down, along, and up into the next word
        const last = pts[pts.length - 1];
        const next = glyphWalk(word[0]).walk[0];
        const nextX = left + (x + SPACE + next[0]) * s;
        pts.push([last[0], baseY + DIP * s], [nextX, baseY + DIP * s]);
        x += SPACE;
      }
      [...word].forEach((ch, ci) => {
        const g = glyphWalk(ch);
        if (ci) {
          // A straight join along the baseline would run under part of a letter when the last
          // one doesn't end at its right edge (F, P, T...) or this one doesn't start at its left
          // (T, V, Y...): it would turn an F into an E. Then the pen dips under the baseline.
          const prev = glyphWalk(word[ci - 1]);
          const out = prev.walk[prev.walk.length - 1];
          const into = g.walk[0];
          if (out[0] < prev.w - 0.01 || out[1] > 0.01 || into[0] > 0.01 || into[1] > 0.01) {
            const last = pts[pts.length - 1];
            pts.push([last[0], baseY + DIP * s], [left + (x + TRACK + into[0]) * s, baseY + DIP * s]);
          }
          x += TRACK;
        }
        g.walk.forEach(([gx, gy]) => pts.push(at(x + gx, gy, baseY, left)));
        x += g.w;
      });
    });
  });
  let d = '';
  let length = 0;
  pts.forEach((p, i) => {
    d += `${i ? 'L' : 'M'}${p[0].toFixed(2)} ${p[1].toFixed(2)}`;
    if (i) length += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
  });
  return { d, length };
};

// ---------- the drawing ----------
// the drawing area in viewBox units; Cassette passes its screen's shape
const VB_W = 270;
const VB_H = 58;
const SPEED = 420;    // viewBox units the pen moves a second

// Fills the box it's put in, drawn in the color given.
const EtchLabel = ({ text, vb = [VB_W, VB_H], color }) => {
  const [vbW, vbH] = vb;
  const { d, length } = useMemo(() => etchPath(text, vbW, vbH), [text, vbW, vbH]);
  const path = useRef(null);
  const [shaking, setShaking] = useState(false);
  const first = useRef(true);

  // draw it: the line appears at an even speed (all at once if motion is turned down)
  useLayoutEffect(() => {
    const el = path.current;
    if (!el || !length) return undefined;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const draw = () => {
      el.style.transition = 'none';
      el.style.strokeDasharray = `${length} ${length}`;
      el.style.strokeDashoffset = reduce ? '0' : `${length}`;
      if (reduce) return;
      el.getBoundingClientRect();
      const secs = Math.min(6, Math.max(1.2, length / SPEED));
      raf = requestAnimationFrame(() => {
        el.style.transition = `stroke-dashoffset ${secs}s linear`;
        el.style.strokeDashoffset = '0';
      });
    };
    // new words on a tape already in: shake the old drawing off first
    let timer = 0;
    if (first.current || reduce) {
      first.current = false;
      draw();
    } else {
      setShaking(true);
      el.style.transition = 'opacity .35s';
      el.style.opacity = '0';
      timer = setTimeout(() => {
        setShaking(false);
        el.style.opacity = '1';
        draw();
      }, 450);
    }
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); };
  }, [d, length]);

  return (
    <Bare className="sbc-etch" $shaking={shaking} role="img" aria-label={text} style={color ? { '--etch-ink': color } : undefined}>
      <svg viewBox={`0 0 ${vbW} ${vbH}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <path ref={path} d={d} />
      </svg>
    </Bare>
  );
};

const shake = keyframes`
  0%, 100% { transform: translate(0, 0) rotate(0); }
  15% { transform: translate(-.25rem, -.1rem) rotate(-2deg); }
  35% { transform: translate(.25rem, .1rem) rotate(2deg); }
  55% { transform: translate(-.2rem, .05rem) rotate(-1.5deg); }
  75% { transform: translate(.15rem, -.05rem) rotate(1deg); }
`;

// fills its box; ink from --etch-ink
const Bare = styled.div`
  width: 100%;
  height: 100%;
  ${(p) => p.$shaking && css`animation: ${shake} .45s ease-in-out;`}
  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
  }
  path {
    fill: none;
    stroke: var(--etch-ink, #45494C);
    stroke-width: 1.15px;
    stroke-linejoin: round;
    stroke-linecap: round;
    vector-effect: non-scaling-stroke;
  }
`;

export default EtchLabel;
