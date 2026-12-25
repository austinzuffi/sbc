import React, { useEffect, useRef } from 'react';
import { onBeat } from '../beat';

// The contour theme's picture, behind everything: the groves, and the wheel of lines behind the
// tapes with a glow lying on it (themes/contour.css, drawn by scripts/contour-art.cjs).
//
// The glow follows the bass. All that changes is one layer's opacity, in steps too small to see,
// at most ten times a second, and the browser glides between them without drawing a line again.
const EVERY_MS = 100;
const STEPS = 25;
const REST = .15;

const Contours = () => {
  const glow = useRef(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let shown = -1;
    let last = 0;
    return onBeat((beat) => {
      const now = performance.now();
      if (beat && now - last < EVERY_MS) return;
      last = now;
      const next = Math.round((REST + (1 - REST) * beat) * STEPS) / STEPS;
      if (next === shown) return;
      shown = next;
      glow.current?.style.setProperty('opacity', next);
    });
  }, []);

  return (
    <div className="sbc-contours" aria-hidden="true">
      <div className="sbc-contours-wheel">
        <div className="sbc-contours-light"><div ref={glow} className="sbc-contours-glow" /></div>
      </div>
    </div>
  );
};

export default Contours;
