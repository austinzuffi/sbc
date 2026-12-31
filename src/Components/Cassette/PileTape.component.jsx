import React, { memo, useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, animate, useDragControls, useReducedMotion } from 'framer-motion';

import { CassetteFace } from './Cassette.component';
import { Spine } from './spines';
import './spines.css';

const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
// a press shorter than this is a tap, which loads the tape; a longer one is just a look
const TAP_MS = 280;
// on phones, a press that moved this far is a pull, unless it's a swipe (px, as in useSlide)
const PULL = 8;
// each tape sits a little off-line, like a real pile
export const NUDGE = ['-.5rem', '.35rem', '-.15rem', '.6rem', '-.35rem', '.2rem'];

// One tape lying in the pile, spine out. Press it and it slides out and turns to face you;
// drag it onto the radio and it loads; let go anywhere else and it goes back in the pile.
// swiped: on phones, a ref that says the press is a swipe to the jukebox, so not for the tape.
const PileTape = ({ track, index, activeTrack, setActiveTrack, constraintsRef, swiped }) => {
  const reduce = useReducedMotion();
  const face = useRef(null);
  const pressedAt = useRef(0);
  const dragging = useRef(false);
  const drags = useDragControls();
  const pressed = useRef(null);
  const [out, setOut] = useState(false);
  const name = track.station || track.title || 'Mystery Tape';

  // At rest the box sits half its depth back, so the spine is in the page's plane. The depth is
  // the face's height (--tape-d in spines.css, bigger on wide screens), measured so they agree.
  const restZ = () => -((face.current ? face.current.offsetHeight : 10 * rem()) / 2);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const z = useMotionValue(restZ());
  const rotateX = useMotionValue(0);

  const move = (value, to, soft) => animate(value, to, reduce ? { duration: 0 }
    : soft ? { type: 'spring', stiffness: 300, damping: 30 } : { type: 'spring', stiffness: 220, damping: 24 });

  // turn the face toward you (pulled out) or back to spine-out (in the pile)
  const turn = (toFace) => {
    setOut(toFace);
    move(rotateX, toFace ? -90 : 0);
    move(z, toFace ? 1.5 * rem() : restZ());
  };

  // Is the tape over the radio? Anywhere on it counts, on every screen: the face reaching the
  // radio's top edge, overlapping it sideways. (Aiming for the slot itself was too fiddly.)
  // Measured each time, so it stays right after a resize or the phone turning.
  const overRadio = () => {
    if (!face.current) return false;
    const t = face.current.getBoundingClientRect();
    const target = document.getElementById('radio-body');
    if (!target) return false;
    const r = target.getBoundingClientRect();
    return t.right >= r.left && t.left <= r.right && t.bottom >= r.top;
  };

  // load it as soon as it gets there while being dragged
  useEffect(() => {
    const check = () => {
      if (!activeTrack && dragging.current && overRadio()) setActiveTrack(track);
    };
    const offX = x.on('change', check);
    const offY = y.on('change', check);
    return () => { offX(); offY(); };
  });

  // after the first layout, and when the screen size changes the tape's size
  useEffect(() => {
    const settle = () => { if (!out) z.set(restZ()); };
    settle();
    window.addEventListener('resize', settle);
    return () => window.removeEventListener('resize', settle);
  });

  // Framer Motion also moves a tape when the tape or the window changes size, to keep its share
  // of the way between the drag limits. A tape in the pile belongs where the page puts it, so
  // put it back (the oil theme's tapes can be smaller, and change as you pick its crayon).
  const lying = useRef(true);
  lying.current = !out;
  useEffect(() => {
    const home = () => requestAnimationFrame(() => {
      if (!lying.current || dragging.current || !face.current) return;
      x.jump(0);
      y.jump(0);
      z.set(restZ());
    });
    const sizes = new ResizeObserver(home);
    sizes.observe(face.current);
    if (constraintsRef.current) sizes.observe(constraintsRef.current);
    return () => sizes.disconnect();
  }, []);

  const load = () => { if (!activeTrack) setActiveTrack(track); };

  return (
    <motion.div
      className="sbc-pile-tape"
      data-out={out ? 'yes' : 'no'}
      drag
      dragControls={drags}
      dragListener={!swiped}
      dragConstraints={constraintsRef}
      dragSnapToOrigin
      dragElastic={0.15}
      dragMomentum={false}
      style={{ x, y, zIndex: out ? 50 : 20 - index, left: NUDGE[index % NUDGE.length] }}
      onPointerDown={(e) => {
        pressedAt.current = performance.now();
        dragging.current = false;
        pressed.current = swiped && e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
        turn(true);
      }}
      onPointerMove={(e) => {
        const from = pressed.current;
        if (!from) return;
        if (swiped.current) { pressed.current = null; turn(false); return; }
        if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < PULL) return;
        pressed.current = null;
        drags.start(e);
      }}
      onPointerUp={() => { pressed.current = null; }}
      onPointerCancel={() => { pressed.current = null; }}
      onDragStart={() => { dragging.current = true; }}
      onDragEnd={() => {
        dragging.current = false;
        // let go on the radio: load it, even if the last move didn't count yet
        if (!activeTrack && overRadio()) setActiveTrack(track);
        else turn(false);
      }}
      onTap={() => {
        if (dragging.current) return;
        if (swiped?.current) { turn(false); return; }
        if (performance.now() - pressedAt.current < TAP_MS) load();
        else turn(false);
      }}
      onTapCancel={() => { if (!dragging.current) turn(false); }}
      onHoverStart={() => { if (!out) move(rotateX, -14, true); }}
      onHoverEnd={() => { if (!out) move(rotateX, 0, true); }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); load(); }
      }}
      onFocus={() => { if (!out) move(rotateX, -14, true); }}
      onBlur={() => { if (!out) move(rotateX, 0, true); }}
      role="button"
      tabIndex={0}
      aria-label={`Load the ${name} tape`}
    >
      <motion.div className="sbc-pile-box" style={{ z, rotateX }}>
        <div className="sbc-pile-side sbc-pile-front"><Spine track={track} name={name} /></div>
        <div ref={face} className="sbc-pile-side sbc-pile-top"><CassetteFace track={track} name={name} /></div>
        <div className="sbc-pile-side sbc-pile-end sbc-pile-left" />
        <div className="sbc-pile-side sbc-pile-end sbc-pile-right" />
      </motion.div>
    </motion.div>
  );
};

// A blank tape shown in the pile while the station list loads: the plain black spine, no name.
export const BlankTape = ({ index }) => (
  <div className="sbc-pile-tape sbc-pile-blank" style={{ left: NUDGE[index % NUDGE.length], animationDelay: `${index * 0.15}s` }} aria-hidden="true">
    <div className="sbc-spine s-fb wear">
      <div className="in"><div className="grow" /><span className="vtag">C90</span></div>
    </div>
  </div>
);

// the station list is checked every 10 seconds: only a tape that changed is drawn again
export default memo(PileTape);
