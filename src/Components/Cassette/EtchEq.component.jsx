import React, { useEffect, useRef } from 'react';
import styled from 'styled-components';

import { canHearRadio, listenToRadio } from '../../radioAudio';

// An equalizer drawn on the tape's Etch A Sketch screen, under the label: one line that never
// lifts, stepping up into a bar for each band and back down to the baseline. It moves with the
// sound actually coming out of the radio, and lies flat when nothing is heard (paused,
// buffering, muted, a silent stream).
//
// mode: 'off' (flat), 'live' (the radio plays in this page) or 'cast' (it plays on a
// Chromecast, so there's nothing here to hear: a slow, gentle wave instead). Where the page
// can't hear the radio without risking playback (iPhones, see radioAudio.js) 'live' gets the
// gentle wave too.

const BANDS = 18;
const VB_W = 270;
const VB_H = 14;
const BASE = VB_H - 1;   // the baseline, just above the bottom of the screen
const TOP = 1.5;         // a full bar reaches this high
const FILL = 0.62;       // how much of its slot a bar takes; the rest is the gap
const LOW_HZ = 45;
const HIGH_HZ = 14000;
const FPS = 30;
const FPS_REDUCED = 4;   // prefers-reduced-motion: a few steps a second, no glide
const QUIET = 0.05;      // below this everything counts as silence
// Music has less energy the higher it goes, so the right-hand bars would hardly move; the
// highest band is lifted this much (on the analyser's decibel scale), the ones between less.
const TILT = 0.28;

// the path for the given bar heights (0..1)
const linePath = (levels) => {
  const slot = VB_W / BANDS;
  const bar = slot * FILL;
  let d = `M0 ${BASE}`;
  levels.forEach((v, i) => {
    const x0 = i * slot + (slot - bar) / 2;
    const x1 = x0 + bar;
    const y = (BASE - Math.max(0, Math.min(1, v)) * (BASE - TOP)).toFixed(2);
    d += `L${x0.toFixed(2)} ${BASE}L${x0.toFixed(2)} ${y}L${x1.toFixed(2)} ${y}L${x1.toFixed(2)} ${BASE}`;
  });
  return `${d}L${VB_W} ${BASE}`;
};
const FLAT = linePath(new Array(BANDS).fill(0));

// which FFT bins make up each band: spaced evenly by pitch, not by Hz
const bandBins = (analyser) => {
  const hzPerBin = analyser.context.sampleRate / analyser.fftSize;
  const edges = Array.from({ length: BANDS + 1 }, (_, i) => LOW_HZ * (HIGH_HZ / LOW_HZ) ** (i / BANDS));
  return edges.slice(0, -1).map((lo, i) => {
    const a = Math.max(1, Math.floor(lo / hzPerBin));
    const b = Math.max(a + 1, Math.ceil(edges[i + 1] / hzPerBin));
    return [a, b];
  });
};

const EtchEq = ({ mode }) => {
  const path = useRef(null);

  useEffect(() => {
    const el = path.current;
    if (!el) return undefined;
    el.setAttribute('d', FLAT);
    if (mode === 'off') return undefined;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gap = 1000 / (reduce ? FPS_REDUCED : FPS);
    const hear = mode === 'live' && canHearRadio();
    const analyser = hear ? listenToRadio() : null;
    const bins = analyser ? bandBins(analyser) : null;
    const data = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const levels = new Array(BANDS).fill(0);
    let frame = 0;
    let last = 0;
    let flat = true;

    const read = (now) => {
      if (analyser) {
        analyser.getByteFrequencyData(data);
        let loudest = 0;
        const next = bins.map(([a, b], i) => {
          let sum = 0;
          for (let i = a; i < b; i++) sum += data[i];
          const raw = sum / (b - a) / 255;
          loudest = Math.max(loudest, raw);
          return raw > 0.02 ? raw + TILT * (i / (BANDS - 1)) : 0;
        });
        next.forEach((v, i) => {
          const target = loudest < QUIET ? 0 : v ** 1.4;
          // bars jump up and fall back gently, like a real meter
          levels[i] = reduce || target > levels[i] ? target : levels[i] + (target - levels[i]) * 0.35;
        });
      } else {
        // nothing to hear: a low wave rolling slowly across
        const t = now / 1000;
        for (let i = 0; i < BANDS; i++) levels[i] = 0.18 + 0.12 * Math.sin(t * 1.6 - i * 0.55);
      }
    };

    const draw = (now) => {
      frame = requestAnimationFrame(draw);
      if (now - last < gap) return;
      last = now;
      read(now);
      const still = levels.every((v) => v < 0.01);
      if (still && flat) return;   // already lying flat: nothing to redraw
      flat = still;
      el.setAttribute('d', still ? FLAT : linePath(levels));
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      el.setAttribute('d', FLAT);
    };
  }, [mode]);

  return (
    <Strip className="sbc-etch-eq" aria-hidden="true">
      <svg viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="none">
        <path ref={path} d={FLAT} />
      </svg>
    </Strip>
  );
};

// fills its box; ink from --etch-ink, like the label
const Strip = styled.div`
  width: 100%;
  height: 100%;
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

export default EtchEq;
