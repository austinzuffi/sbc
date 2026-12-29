import React, { useEffect, useRef } from 'react';
import styled from 'styled-components';

// The volume knob, half on the radio's right edge: a chunky plastic dial like the TV's channel
// knob, with the radio's own outline. It turns from 0 (pointing down-left) to 11 (down-right).
// value is 0..1 (what audio.volume and the Chromecast take); the knob shows it as 0..11.
const TOP = 11;
const SWEEP = 270;            // degrees from 0 to 11
const STEP = 1 / (TOP * 2);   // a key press or wheel notch moves half a number
const DRAG = 120;             // pixels of dragging from 0 to 11

const clamp = (v) => Math.min(1, Math.max(0, v));

const VolumeKnob = ({ value, onChange, label = 'Volume', className = 'sbc-volume' }) => {
  const dial = useRef(null);
  const drag = useRef(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const set = (v) => onChange(clamp(v));

  // drag up to turn it up, down to turn it down
  const onPointerDown = (e) => {
    e.preventDefault();
    dial.current.focus();
    dial.current.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY };
  };
  const onPointerMove = (e) => {
    if (!drag.current) return;
    const moved = drag.current.y - e.clientY;
    drag.current.y = e.clientY;
    set(valueRef.current + moved / DRAG);
  };
  const onPointerUp = () => { drag.current = null; };

  const onKeyDown = (e) => {
    const moves = {
      ArrowUp: STEP, ArrowRight: STEP, ArrowDown: -STEP, ArrowLeft: -STEP,
      PageUp: 1 / TOP, PageDown: -1 / TOP,
    };
    if (e.key in moves) set(value + moves[e.key]);
    else if (e.key === 'Home') set(0);
    else if (e.key === 'End') set(1);
    else return;
    e.preventDefault();
  };

  // scrolling over the knob turns it (React's wheel listener can't stop the page scrolling)
  useEffect(() => {
    const el = dial.current;
    const onWheel = (e) => {
      e.preventDefault();
      set(valueRef.current + (e.deltaY < 0 ? STEP : -STEP));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  const shown = Math.round(value * TOP * 2) / 2;
  return (
    <Dial
      ref={dial}
      className={className}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={TOP}
      aria-valuenow={shown}
      aria-valuetext={`${label} ${shown} of ${TOP}`}
      title={`${label}: ${shown}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      style={{ '--turn': `${(value - 0.5) * SWEEP}deg` }}
    >
      <Mark className={`${className}-mark`} />
    </Dial>
  );
};

const Dial = styled.div`
  position: absolute;
  z-index: 1; /* above the page's dimming layer, like the buttons */
  top: 50%;
  right: -1.5rem;
  width: 2.9rem;
  height: 2.9rem;
  margin-top: -1.45rem;
  box-sizing: border-box;
  border-radius: 50%;
  background: var(--knob);
  border: outset .3rem var(--radio-edge);
  transform: rotate(var(--turn));
  transition: transform .08s;
  cursor: ns-resize;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  outline: none;
  &:focus-visible {
    box-shadow: 0 0 0 .15rem var(--btn-ink);
  }
  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;

// the pointer: a thick bar from the middle to the top edge
const Mark = styled.div`
  position: absolute;
  left: 50%;
  top: .15rem;
  width: .3rem;
  height: 40%;
  margin-left: -.15rem;
  border-radius: .2rem;
  background: var(--btn-ink);
  pointer-events: none;
`;

export default VolumeKnob;
