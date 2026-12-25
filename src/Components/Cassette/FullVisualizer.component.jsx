import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styled, { keyframes } from 'styled-components';

import { useDoubleTap } from './useDoubleTap';

// The Easter egg: double-tap the tape's Etch A Sketch and the TV's MilkDrop visualizer fills
// the whole screen, sideways on a phone. Tap for the next preset; double-tap, Back or Esc to
// leave. It only listens to a copy of the radio's sound (radioNode), so the radio plays on
// exactly as before, locked phone included. Not offered on iPhones yet (see canHearRadio).
const Visualizer = lazy(() => import('../TV/Visualizer.component'));

const isTouch = () => window.matchMedia && !window.matchMedia('(pointer: fine)').matches;

const FullVisualizer = ({ onClose, station }) => {
  const box = useRef(null);
  const close = useRef(() => {});
  const [presetClicks, setPresetClicks] = useState(0);

  useEffect(() => {
    const el = box.current;
    let closing = false;
    let wasFull = false;
    // an entry in the history, so Back closes this instead of leaving the site
    window.history.pushState({ sbcVisualizer: true }, '');
    const done = (fromBack) => {
      if (closing) return;
      closing = true;
      if (!fromBack) window.history.back();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      try { window.screen.orientation?.unlock?.(); } catch { /* not locked */ }
      onClose();
    };
    close.current = () => done(false);
    const onPop = () => done(true);
    // left full screen another way (Esc, Android's Back or swipe)
    const onFull = () => {
      if (document.fullscreenElement) wasFull = true;
      else if (wasFull) done(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') done(false); };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFull);
    // full screen, turned sideways where the phone allows it (Android Chrome, in full screen);
    // where it doesn't, the CSS below turns the picture instead
    el.requestFullscreen?.({ navigationUI: 'hide' })
      .then(() => window.screen.orientation?.lock?.('landscape'))
      .catch(() => {});
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFull);
    };
  }, [onClose]);

  const onTap = useDoubleTap(() => close.current(), () => setPresetClicks((n) => n + 1));

  return createPortal(
    // events from a portal still bubble to the tape in React: stop them here, or the
    // double-tap that closes this would open it again
    <Overlay ref={box} onPointerUp={(e) => { e.stopPropagation(); onTap(e); }} onPointerDown={(e) => e.stopPropagation()}>
      <Stage>
        <Suspense fallback={null}>
          <Visualizer nextPreset={presetClicks} station={station} light={isTouch()} listen="copy" />
        </Suspense>
      </Stage>
      <Hint>double-tap to close</Hint>
    </Overlay>,
    document.body,
  );
};

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 10000;
  background: #000;
  overflow: hidden;
  touch-action: manipulation;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
`;

// landscape: the picture fills the screen. Portrait (a phone that wouldn't turn): the
// picture is drawn landscape and turned a quarter, so it fills the screen sideways.
const Stage = styled.div`
  position: absolute;
  inset: 0;
  @media (orientation: portrait) {
    inset: auto;
    top: 50%;
    left: 50%;
    width: 100vh;
    height: 100vw;
    transform: translate(-50%, -50%) rotate(90deg);
  }
`;

const fade = keyframes`
  0%, 60% { opacity: .8; }
  100% { opacity: 0; }
`;

const Hint = styled.div`
  position: absolute;
  left: 50%;
  bottom: 1.2rem;
  transform: translateX(-50%);
  font-family: 'Press Start 2P', monospace;
  font-size: .55rem;
  color: #fff;
  text-shadow: 0 0 .3rem #000;
  pointer-events: none;
  opacity: 0;
  animation: ${fade} 3s ease-out;
  @media (orientation: portrait) {
    left: 1.2rem;
    bottom: 50%;
    transform: translate(-50%, 50%) rotate(90deg);
  }
`;

export default FullVisualizer;
