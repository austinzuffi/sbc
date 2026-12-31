import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animate, motionValue } from 'framer-motion';

// Phones: the tapes and the jukebox lie side by side above the tape player, and a swipe brings the
// other one in. The tapes come first; the jukebox's edge shows beside them, with a handle to tap.
// Where they are is one number, --at, on both (Player and wallbox.css move them by it): 0 is the
// tapes, 1 is the jukebox.

const SIDE_KEY = 'sbc.side';
const START = 8;         // px before a press is a swipe, or a tape being pulled
const FAR = .3;          // this much of the way, and it goes on by itself
const FLICK = .25;       // px per ms: a quick one goes on from anywhere
const SPRING = { type: 'spring', stiffness: 320, damping: 34 };

const savedSide = () => {
  try {
    return localStorage.getItem(SIDE_KEY);
  } catch {
    return null;
  }
};
const saveSide = (side) => {
  try {
    localStorage.setItem(SIDE_KEY, side);
  } catch {
    // private browsing: it opens on the tapes again
  }
};
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// on: a phone. area: ref to what can be swiped (the whole player). Returns the side, a way to change
// it, and swiped: true while the press that's going on (or just ended) moved the page.
export default function useSlide(on, area) {
  const [side, setSide] = useState(() => (savedSide() === 'jukebox' ? 'jukebox' : 'tapes'));
  const sideNow = useRef(side);
  sideNow.current = side;
  const [at] = useState(() => motionValue(side === 'jukebox' ? 1 : 0));
  const swiped = useRef(false);
  const moving = useRef(null);

  const go = useCallback((to, velocity = 0) => {
    moving.current?.stop();
    moving.current = animate(at, to === 'jukebox' ? 1 : 0, still() ? { duration: 0 } : { ...SPRING, velocity });
    if (to !== sideNow.current) saveSide(to);
    setSide(to);
  }, [at]);

  useLayoutEffect(() => {
    if (!on) return undefined;
    const show = (v) => area.current?.querySelectorAll('.sbc-tapes, .sbc-wall').forEach((el) => el.style.setProperty('--at', v));
    show(at.get());
    return at.on('change', show);
  }, [on, at, area]);

  useEffect(() => {
    const el = area.current;
    if (!on || !el) return undefined;
    let press = null;
    const down = (e) => {
      swiped.current = false;
      press = null;
      // the player's buttons and both volume knobs keep their own presses; so does the jukebox's inside
      if (!e.isPrimary || e.button > 0 || e.target.closest('#radio-body, [role="slider"], .sbc-crate, a')) return;
      const wall = el.querySelector('.sbc-wall');
      press = { x: e.clientX, y: e.clientY, from: at.get(), far: parseFloat(wall?.style.getPropertyValue('--wb-tuck')) || el.clientWidth, trail: [{ x: e.clientX, t: e.timeStamp }] };
    };
    const move = (e) => {
      if (!press || !e.isPrimary) return;
      const dx = e.clientX - press.x, dy = e.clientY - press.y;
      if (!swiped.current) {
        if (Math.hypot(dx, dy) < START) return;
        // mostly sideways, and toward the other one; anything else is for the tape under the finger
        const toward = sideNow.current === 'tapes' ? dx < 0 : dx > 0;
        if (!toward || Math.abs(dx) < Math.abs(dy) * 1.2) { press = null; return; }
        swiped.current = true;
        moving.current?.stop();
        press.from = at.get();
        press.x = e.clientX;
      }
      press.trail.push({ x: e.clientX, t: e.timeStamp });
      while (press.trail.length > 2 && e.timeStamp - press.trail[0].t > 100) press.trail.shift();
      at.set(Math.min(1, Math.max(0, press.from - (e.clientX - press.x) / press.far)));
    };
    const up = (e) => {
      if (!press || !e.isPrimary) return;
      const { trail, far } = press;
      press = null;
      if (!swiped.current) return;
      const first = trail[0];
      // a finger that stopped before it let go isn't a flick
      const speed = first && e.timeStamp - trail.at(-1).t < 80 ? (e.clientX - first.x) / Math.max(1, e.timeStamp - first.t) : 0;
      const back = sideNow.current, other = back === 'tapes' ? 'jukebox' : 'tapes';
      const gone = back === 'tapes' ? at.get() : 1 - at.get();
      const onward = back === 'tapes' ? -speed : speed;
      go(e.type !== 'pointercancel' && (onward > FLICK || (gone > FAR && onward > -FLICK)) ? other : back, -speed * 1000 / far);
    };
    // with a mouse, the press that swiped would still click what it ended on
    const click = (e) => {
      if (!swiped.current) return;
      swiped.current = false;
      e.preventDefault();
      e.stopPropagation();
    };
    // before the tapes hear about it, so they know whose press it is
    const early = { capture: true };
    const heard = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['click', click]];
    for (const [name, f] of heard) el.addEventListener(name, f, early);
    return () => { for (const [name, f] of heard) el.removeEventListener(name, f, early); };
  }, [on, at, area, go]);

  // The first time, the jukebox leans in for a moment, so people know it's there.
  useEffect(() => {
    if (!on || savedSide() || still()) return undefined;
    const t = setTimeout(() => {
      if (sideNow.current !== 'tapes' || at.get() !== 0 || document.hidden) return;
      saveSide('tapes');
      moving.current = animate(at, [0, .16, 0], { duration: 1.1, ease: 'easeInOut' });
    }, 1800);
    return () => clearTimeout(t);
  }, [on, at]);

  return { side, go, swiped };
}
