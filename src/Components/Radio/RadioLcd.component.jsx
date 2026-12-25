import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import styled from 'styled-components';

import { startLevels } from '../../radioLevels';
import { tellBeat } from '../../beat';

// The radio's screen, in every theme: a dot-matrix LCD laid out like a sports watch's. Its
// dots and letters are in the screen's ink (currentColor), so each theme's screen colors it
// (--screen / --screen-ink in index.css, plus touches in themes/*.css). Before 2026-12-19 only
// ansi had it; the other themes showed the song as plain text.
//
//   top row:   the station, then a signal meter and how long you've been tuned in. It sits
//              between the plus (top left) and the cast button (top right); the bottom line stops short of recently played (bottom right).
//   middle:    a graph of the sound in columns of dots, the way a watch draws a tide graph.
//              The lows sit at both edges and the highs meet in the middle, so music makes
//              two hills. The unlit dots stay faintly visible, like a real screen.
//   bottom:    the song (or what the radio is doing) on one line, scrolling when it's long.
//
// eq is the tape's equalizer mode (see radioLevels.js): 'off' leaves the graph dark, 'cast'
// rolls a slow tide across it.

const HALF = 20;            // bands: each half of the graph shows all of them
const COLS = HALF * 2;
const ROWS = 7;
const CELL_W = 3;
const CELL_H = 2;
const DOT_W = 2;
const DOT_H = 1.3;
const VB_W = COLS * CELL_W - (CELL_W - DOT_W);
const VB_H = ROWS * CELL_H - (CELL_H - DOT_H);

const dot = (c, r) => `M${c * CELL_W} ${(ROWS - 1 - r) * CELL_H}h${DOT_W}v${DOT_H}h-${DOT_W}z`;
// every dot, for the faint unlit screen
const GHOST = Array.from({ length: COLS }, (_, c) => Array.from({ length: ROWS }, (_, r) => dot(c, r)).join('')).join('');
// the dots lit for the given band levels (0..1): band 0 (the lows) at both edges
const litPath = (levels) => {
  let d = '';
  for (let c = 0; c < COLS; c++) {
    const band = c < HALF ? c : COLS - 1 - c;
    const n = Math.round(Math.max(0, Math.min(1, levels[band])) * ROWS);
    for (let r = 0; r < n; r++) d += dot(c, r);
  }
  return d;
};

// m:ss, or h:mm:ss past an hour
const clock = (ms) => {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

// signal bars: how many are lit for each phase (connecting blinks)
const BARS = { idle: 0, connecting: 3, playing: 3, reconnecting: 1 };

const Signal = ({ phase }) => (
  <svg className="lcd-signal" data-phase={phase} viewBox="0 0 11 8" aria-hidden="true" shapeRendering="crispEdges">
    {[0, 1, 2].map((i) => (
      <rect key={i} x={i * 4} y={6 - i * 3} width="3" height={2 + i * 3} className={i < (BARS[phase] || 0) ? 'on' : 'off'} />
    ))}
  </svg>
);

// how long this tape has been playing; pauses and reconnects keep counting, eject or stop resets
const useTunedIn = (phase, trackId) => {
  const [since, setSince] = useState(null);
  const [, tick] = useState(0);
  useEffect(() => { setSince(null); }, [trackId]);
  useEffect(() => {
    if (phase === 'idle') setSince(null);
    else if (phase === 'playing') setSince((s) => s ?? Date.now());
  }, [phase]);
  useEffect(() => {
    if (!since) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [since]);
  return since ? clock(Date.now() - since) : null;
};

// one line of text that scrolls back and forth when it doesn't fit (the station, the song)
const Marquee = ({ text, className, role }) => {
  const box = useRef(null);
  const line = useRef(null);
  const [run, setRun] = useState(0);

  useLayoutEffect(() => {
    const measure = () => {
      if (!box.current || !line.current) return;
      setRun(Math.max(0, Math.ceil(line.current.scrollWidth - box.current.clientWidth)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [text]);

  // about 30 px a second, in steps a few pixels wide like a real LCD
  const style = run ? { '--lcd-run': `-${run}px`, '--lcd-time': `${Math.max(4, run / 30 + 3)}s`, '--lcd-steps': Math.max(4, Math.round(run / 4)) } : undefined;
  return (
    <div ref={box} className={`lcd-run ${className}`} role={role}>
      <span ref={line} className="lcd-run-line" data-run={run ? 'yes' : 'no'} style={style}>{text}</span>
    </div>
  );
};

// hold: press-and-hold props from useGrab (admins: hold the screen to grab the album)
const RadioLcd = ({ text, station, trackId, phase, eq, likeable, castable, listable, hold }) => {
  const lit = useRef(null);
  const tunedIn = useTunedIn(phase, trackId);

  useEffect(() => {
    const el = lit.current;
    if (!el) return undefined;
    el.setAttribute('d', '');
    const stop = startLevels({
      bands: HALF,
      mode: eq,
      fps: 20,
      // the cast wave is drawn low for the tape; here it fills the graph like a tide
      draw: (levels, still) => {
        el.setAttribute('d', still ? '' : litPath(eq === 'cast' ? levels.map((v) => v * 2.4) : levels));
        tellBeat(levels);
      },
    });
    return () => {
      stop();
      el.setAttribute('d', '');
      tellBeat(null);
    };
  }, [eq]);

  return (
    <Lcd className="sbc-lcd" $likeable={likeable} $castable={castable} $listable={listable} {...hold}>
      <div className="lcd-top" aria-hidden="true">
        <Marquee className="lcd-station" text={station || (trackId ? 'ON AIR' : 'NO TAPE')} />
        <Signal phase={phase} />
        <span className="lcd-time">{tunedIn || '-:--'}</span>
      </div>
      <svg className="lcd-graph" viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="none" aria-hidden="true" shapeRendering="crispEdges">
        <path className="lcd-ghost" d={GHOST} />
        <path ref={lit} className="lcd-lit" d="" />
      </svg>
      <Marquee className="lcd-title" text={text} role="status" />
    </Lcd>
  );
};

const Lcd = styled.div`
  width: 100%;
  height: 100%;
  min-width: 0;
  display: grid;
  grid-template-rows: 1.3rem minmax(0, 1fr) auto;
  row-gap: .15rem;
  text-align: left;

  .lcd-top {
    display: flex;
    align-items: center;
    gap: .35rem;
    min-width: 0;
    padding-left: ${(p) => (p.$likeable ? '1.35rem' : '.1rem')};
    padding-right: ${(p) => (p.$castable ? '1.35rem' : '.1rem')};
    font-size: .55rem;
    line-height: 1;
    letter-spacing: .08em;
    text-transform: uppercase;
  }
  .lcd-station {
    flex: 1 1 auto;
    min-width: 0;
  }
  .lcd-time {
    flex: none;
    font-variant-numeric: tabular-nums;
  }

  .lcd-signal {
    flex: none;
    width: .6rem;
    height: .45rem;
    fill: currentColor;
  }
  .lcd-signal .off { opacity: .15; }
  .lcd-signal[data-phase="connecting"] .on {
    animation: lcd-blink 1s steps(2, start) infinite;
  }

  .lcd-graph {
    display: block;
    width: 100%;
    height: 100%;
  }
  .lcd-ghost { fill: currentColor; opacity: .1; }
  .lcd-lit { fill: currentColor; }

  .lcd-run {
    overflow: hidden;
    white-space: nowrap;
  }
  .lcd-title {
    margin-right: ${(p) => (p.$listable ? '1.1rem' : '0')};
    font-size: .7rem;
    line-height: 1.2;
  }
  .lcd-run-line {
    display: inline-block;
    padding: 0 .1rem;
  }
  .lcd-run-line[data-run="yes"] {
    animation: lcd-run var(--lcd-time) steps(var(--lcd-steps)) infinite alternate;
  }

  @keyframes lcd-run {
    0%, 15% { transform: translateX(0); }
    85%, 100% { transform: translateX(var(--lcd-run)); }
  }
  @keyframes lcd-blink {
    to { visibility: hidden; }
  }
  @media (prefers-reduced-motion: reduce) {
    .lcd-run-line[data-run="yes"] { animation: none; display: inline; }
    .lcd-run { text-overflow: ellipsis; }
    .lcd-signal[data-phase="connecting"] .on { animation: none; opacity: .6; }
  }
`;

export default RadioLcd;
