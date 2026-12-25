import React from 'react';
import styled, { keyframes } from 'styled-components';
import { drawFilm, FPS, FRAMES, FRAME_H, FRAME_W, STILL } from './tangle';

// The cartoon of a tape in a knot (tangle.js), over the label of the tape in the radio while it's
// loading or has lost the station. Only there while it's needed: the browser runs the loop (one
// strip sliding past in steps, no timers), and stops it when the page is out of sight. It's
// decoration: the radio's screen says in words what is going on.
//
// It waits a moment before it shows, so a station that starts right away doesn't flash it.
export const WAIT = '.4s';

const TapeTangle = () => (
  <Window className="sbc-tangle" aria-hidden="true">
    <svg viewBox={`0 0 ${FRAME_W * FRAMES} ${FRAME_H}`} focusable="false" dangerouslySetInnerHTML={{ __html: drawFilm() }} />
  </Window>
);

const appear = keyframes`
  from { visibility: hidden; }
`;
const roll = keyframes`
  to { transform: translateX(-100%); }
`;

// one frame wide, in the middle of the screen; the strip hangs out to the right of it
const Window = styled.div`
  position: absolute;
  inset: 0;
  margin: auto;
  height: 100%;
  max-width: 100%;
  aspect-ratio: ${FRAME_W} / ${FRAME_H};
  overflow: hidden;
  pointer-events: none;
  animation: ${appear} ${WAIT} step-end backwards;

  svg {
    display: block;
    width: ${FRAMES * 100}%;
    height: 100%;
    animation: ${roll} ${FRAMES / FPS}s steps(${FRAMES}) ${WAIT} infinite;
  }
  @media (prefers-reduced-motion: reduce) {
    svg { animation: none; transform: translateX(${(-STILL / FRAMES) * 100}%); }
  }

  /* ink and flat colors; the cassette's own are the theme's (--tangle in index.css) */
  path { fill: none; stroke: #2b2a2c; stroke-linecap: round; stroke-linejoin: round; }
  .tt-shell { fill: var(--tangle); stroke-width: 1.5; }
  .tt-label { fill: var(--tangle-label); }
  .tt-line { stroke-width: 1.5; }
  .tt-thin { stroke-width: .9; }
  .tt-white { fill: #fff; stroke-width: 1.3; }
  .tt-ink { fill: #2b2a2c; stroke: none; }
  .tt-edge { stroke-width: 4; stroke-linecap: butt; }
  .tt-tape { stroke: #8a5a35; stroke-width: 2.2; }
`;

export default TapeTangle;
