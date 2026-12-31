import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { JOIN, frontOf, keepPick } from '../../jukebox';
import { dayOf, labelOf, split, wallPages } from '../../menu';
import skull from '../../Images/pirate/skull.svg';

// The jukebox on the shelf: a wall box, like the ones at the tables of a diner, if somebody had made it
// in 1985. Press a title and the song goes in line for everyone; the arrows turn the title pages; its
// name opens the inside (Crate). It plays in the page's one player, so it has no volume of its own.
// Every skin has its own: themes/wallbox.css.

// what the foot of each says, and what it calls the first page
const SAYS = {
  classic: ['every song is free', 'goes well next'],
  jelly: ['SBC-45 ジュークボックス', 'goes well next'],
  ansi: ['aux out', 'goes well next'],
  oil: ['every song is free', 'goes well next'],
  pirate: ['no licence, no ads', 'next on the air'],
};

// Everything on the box is sized in em, so one width sets it all. It takes the room it's given on the
// shelf, and where that would make the words too small it goes with fewer titles.
const ROWS = [5, 4, 3, 2];
const LEAST = 11.4;      // px
const fit = (el, pop) => {
  const room = el.parentElement;
  const widest = Math.min(room.clientWidth, pop ? 448 : 520), em = .033;
  let width;
  for (const rows of ROWS) {
    el.dataset.rows = rows;
    el.style.setProperty('--wb', `${widest}px`);
    el.style.setProperty('--wb-em', em);
    width = Math.floor(widest * Math.min(1, room.clientHeight / el.offsetHeight));
    // a narrow phone: the width is the limit, and fewer titles wouldn't make the words any bigger
    if (width * em >= Math.min(LEAST, Math.floor(widest) * em)) break;
  }
  el.style.setProperty('--wb', `${width}px`);
};

const Card = ({ song, label, at, busy, onPress }) => (
  <button
    className="wb-card"
    type="button"
    data-in={at.mine ? 'mine' : at.on ? 'on' : at.waiting ? 'line' : undefined}
    aria-disabled={busy}
    aria-label={`${label}: ${song.artist ? `${song.artist} - ` : ''}${song.title}. ${at.mine ? 'Yours: press to take it back' : at.on ? 'On now' : at.waiting ? 'In line' : 'Put it in line'}`}
    onClick={() => onPress(song)}
  >
    <b>{label}</b><span>{song.title}<i>{song.artist || ' '}</i></span>
  </button>
);

// pop: a phone, with keys for thumbs. on: it's playing, for this listener.
const WallBox = ({ theme, state, crate, wantCrate, picks, on, canPlay, onListen, onOpen, onKeep, pop }) => {
  const box = useRef(null);
  const [slogan, firstPage] = SAYS[theme] || SAYS.classic;
  const { door } = frontOf(theme);
  const [day] = useState(() => dayOf());
  const { note, press, busy, where } = picks;

  useLayoutEffect(() => {
    const el = box.current;
    const again = () => fit(el, pop);
    again();
    const sizes = new ResizeObserver(again);
    sizes.observe(el.parentElement);
    document.fonts?.ready.then(again);
    return () => sizes.disconnect();
  }, [pop, theme]);

  // the rest of its titles, once the page itself is up
  useEffect(() => {
    const t = setTimeout(wantCrate, 1500);
    return () => clearTimeout(t);
  }, [wantCrate]);

  // The first page changes with the song that's on: not under somebody's pointer.
  const goesWell = state?.goesWell;
  const [over, setOver] = useState(false);
  const [offered, setOffered] = useState([]);
  useEffect(() => { if (goesWell && (!over || !offered.length)) setOffered(goesWell); }, [goesWell, over, offered.length]);

  const pages = useMemo(() => wallPages(crate, offered, day), [crate, offered, day]);
  const [page, setPage] = useState(0);
  const [way, setWay] = useState(1);
  const at = Math.min(page, pages.length - 1);
  const flip = (by) => {
    wantCrate();
    setWay(by);
    setPage((at + by + pages.length) % pages.length);
  };

  // a swipe over the titles turns the page (on phones it goes back to the tapes, and the arrows turn it)
  const touch = useRef(null);
  const onTouchEnd = (e) => {
    const dx = e.changedTouches[0].clientX - touch.current;
    if (Math.abs(dx) > 45) { e.preventDefault(); flip(dx < 0 ? 1 : -1); }
  };

  const now = state?.now && { ...split(state.now.title), by: state.now.by };
  const line = state?.next.length || 0;
  const cards = pages[at].songs;
  const column = (from) => (
    <div>
      {Array.from({ length: 5 }, (_, i) => {
        const song = cards[from + i], label = labelOf(at, from + i);
        return song
          ? <Card key={label} song={song} label={label} at={where(song.code)} busy={busy} onPress={press} />
          : <span key={label} className="wb-card wb-blank" aria-hidden="true"><b>{label}</b></span>;
      })}
    </div>
  );

  return (
    <Place
      ref={box}
      className="sbc-wall"
      data-power={on ? 'on' : 'off'}
      data-pop={pop ? 'yes' : 'no'}
      aria-label={door}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') { setOver(true); wantCrate(); } }}
      onPointerLeave={() => setOver(false)}
    >
      {theme === 'pirate' && <><i className="wb-antenna" /><i className="wb-antenna wb-antenna-b" /></>}
      <div className="wb">
        <button className="wb-crown" type="button" title="Look inside: every record there is" aria-label={`Open the ${door}: every record there is`} onClick={onOpen}>
          {theme === 'pirate' && <img src={skull} alt="" />}
          <em>{door}</em>
          {theme === 'pirate' && <span className="wb-dial" aria-hidden="true">{[88, 92, 96, 100, 104, 108].map((n) => <q key={n}>{n}</q>)}</span>}
          <small className="wb-inside">look inside</small>
        </button>
        <div className="wb-led" role="status">
          {note ? (
            <p>{note.join ? <><a href={JOIN} onClick={() => keepPick(note.join)}>Join or log in</a>, it&rsquo;s free, and {note.join.title} goes in line.</> : note.text}</p>
          ) : (
            <>
              <small>{theme === 'pirate' ? 'ON AIR' : 'ON NOW'}</small>
              <span>{now ? now.title : state === undefined ? 'tuning in...' : state === null ? 'off the air' : 'warming up'}</span>
              <i>{now ? `${now.artist}${now.by ? ` · picked by ${now.by}` : ''}` : ' '}</i>
            </>
          )}
        </div>
        <div className="wb-glass" onTouchStart={(e) => { touch.current = e.touches[0].clientX; wantCrate(); }} onTouchEnd={pop ? undefined : onTouchEnd}>
          <div className="wb-page" key={at} data-way={way > 0 ? 'on' : 'back'}>{column(0)}{column(5)}</div>
        </div>
        <div className="wb-flip">
          <button type="button" aria-label="Turn the titles back" onClick={() => flip(-1)}>&#9664;&#xFE0E;</button>
          <span aria-live="polite">{pages[at].name || firstPage}</span>
          <button type="button" aria-label="Turn the titles" onClick={() => flip(1)}>&#9654;&#xFE0E;</button>
        </div>
        <div className="wb-foot">
          <button className="wb-listen" type="button" disabled={!canPlay} aria-pressed={on} onClick={onListen}>{on ? 'pause' : 'listen'}</button>
          <small>{!canPlay ? 'off the air' : line ? `${line} in line` : slogan}</small>
          {now && <button className="wb-keep" type="button" aria-label={`Keep ${state.now.title}, and find it on Spotify`} title="Keep this song" onClick={() => onKeep(state.now.title)}>+</button>}
        </div>
        {theme === 'jelly' && ['a', 'b', 'c', 'd'].map((s) => <i key={s} className={`wb-screw wb-screw-${s}`} />)}
      </div>
      {theme === 'ansi' && <i className="wb-cord" />}
    </Place>
  );
};

const Place = styled.section`
  position: relative;
`;

export default WallBox;
