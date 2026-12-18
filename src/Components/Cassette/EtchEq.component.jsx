import React, { useEffect, useRef } from 'react';
import styled from 'styled-components';

import { startLevels } from '../../radioLevels';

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

const EtchEq = ({ mode }) => {
  const path = useRef(null);

  useEffect(() => {
    const el = path.current;
    if (!el) return undefined;
    el.setAttribute('d', FLAT);
    if (mode === 'off') return undefined;

    const stop = startLevels({
      bands: BANDS,
      mode,
      draw: (levels, still) => el.setAttribute('d', still ? FLAT : linePath(levels)),
    });

    return () => {
      stop();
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
