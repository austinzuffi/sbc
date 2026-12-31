import React, { useEffect, useRef } from 'react';
import { frontOf } from '../../jukebox';

// The shelf: the tapes and the jukebox side by side on one plank, above the one player that plays
// whatever is picked from either. On phones there is room for one at a time, with a tab for each,
// and a swipe goes between them too (useSlide). How it looks is in themes/shelf.css.

const SPINE = 6.4;       // a spine's width to its height (spines.css)
const GAP = 3.5;         // px between two tapes
const NUDGED = 22;       // px that the pile's crooked tapes stick out by

// Tapes as big as there's room for, counted with the one in the player, so they don't change size
// when it's taken out.
const useTapeSize = (box, count) => {
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const fit = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const tall = (el.clientHeight / Math.max(4, count) - GAP) * SPINE;
      const width = Math.floor(Math.min(22 * rem, el.clientWidth - NUDGED, tall));
      el.style.setProperty('--shelf-tape', `${width}px`);
    };
    fit();
    const sizes = new ResizeObserver(fit);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [box, count]);
};

const Shelf = ({ phone, side, go, theme, count, tapes, jukebox }) => {
  const pile = useRef(null);
  useTapeSize(pile, count);
  const { door } = frontOf(theme);
  const tab = (id, name) => (
    <button key={id} id={`sbc-tab-${id}`} type="button" role="tab" aria-selected={side === id} aria-controls={`sbc-bay-${id}`} onClick={() => go(id)}>{name}</button>
  );
  const bay = (id, name, hint, inside, box) => (
    <section
      id={`sbc-bay-${id}`}
      className={`sbc-bay sbc-bay-${id}`}
      inert={phone && side !== id}
      {...(phone ? { role: 'tabpanel', 'aria-labelledby': `sbc-tab-${id}` } : { 'aria-label': name })}
    >
      <p className="sbc-bay-label">{!phone && <b>{name}</b>} <span>{hint}</span></p>
      <div ref={box} className="sbc-bay-room">{inside}</div>
    </section>
  );
  return (
    <div className="sbc-shelf">
      {phone && <div className="sbc-shelf-tabs" role="tablist" aria-label="What to play">{tab('tapes', 'tapes')}{tab('jukebox', door)}</div>}
      <div className="sbc-shelf-bays">
        {bay('tapes', 'tapes', 'live stations, pick one', tapes, pile)}
        {bay('jukebox', door, 'pick a song, everyone hears it', jukebox)}
      </div>
      <div className="sbc-shelf-plank" aria-hidden="true" />
    </div>
  );
};

export default Shelf;
