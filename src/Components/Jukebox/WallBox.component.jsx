import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { JOIN, frontOf, keepPick } from '../../jukebox';
import { LETTERS, NUMBERS, dayOf, labelOf, placeOf, requestMenu, split, wallPages } from '../../menu';
import { dimWithPage } from '../../dimWithPage';
import NamePlate from './NamePlate.component';
import VolumeKnob from '../Radio/VolumeKnob.component';
import skull from '../../Images/pirate/skull.svg';

// The jukebox on the page: a wall box, like the ones at the tables of a diner, if somebody had made it
// in 1985. A machine of its own beside the tape player: it has its own power, and turning it on stops
// the tape. Press a title, or its letter and number, and the song goes in line for everyone; the arrows
// turn the title pages; its name opens the inside (Crate). Every skin has its own: themes/wallbox.css.

// what the foot of each says, and what it calls the first page
const SAYS = {
  classic: ['every song is free', 'goes well next'],
  jelly: ['SBC-45 ジュークボックス', 'goes well next'],
  ansi: ['aux out', 'goes well next'],
  oil: ['every song is free', 'goes well next'],
  pirate: ['no licence, no ads', 'next on the air'],
};

const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

// Phones: it lies beside the tapes, this many px of it (and its handle) showing at the edge until it's
// swiped in. HANDLE is the handle's own width.
export const PEEK = 38;
const HANDLE = 24;

// Everything on the box is sized in em, so one width sets it all. It takes the room there is above the
// tape player (or beside it, on a phone on its side); where that would make the words too small, it
// goes without the letter and number keys, and then with fewer titles.
const LEVELS = [{ rows: 5, keys: 'yes' }, { rows: 5, keys: 'no' }, { rows: 4, keys: 'no' }, { rows: 3, keys: 'no' }];
const fit = (el, pop) => {
  const player = el.offsetParent, radio = document.getElementById('radio-body');
  if (!player || !radio) return;
  const p = player.getBoundingClientRect(), r = radio.getBoundingClientRect();
  const banner = document.querySelector('.sbc-banner')?.getBoundingClientRect();
  const foot = document.querySelector('.sbc-footer')?.getBoundingClientRect();
  const side = pop && window.innerWidth > window.innerHeight;
  const top = pop ? Math.max(0, (banner?.bottom ?? 0) - p.top) + 8 : parseFloat(getComputedStyle(el).getPropertyValue('--wb-top')) * rem();
  const bottom = (side ? (foot?.top ?? p.bottom) : r.top) - p.top - 10;
  const wide = side ? r.left - HANDLE - 18 : p.width - (pop ? HANDLE + 10 : 24);
  const widest = pop ? Math.min(wide, 28 * rem()) : Math.min(24 * rem(), p.width * .28);
  const em = pop ? .033 : .031, least = pop ? 11.4 : 10;
  let width;
  for (const level of LEVELS.slice(pop ? 1 : 0)) {
    el.dataset.rows = level.rows;
    el.dataset.keys = level.keys;
    el.style.setProperty('--wb', `${widest}px`);
    el.style.setProperty('--wb-em', em);
    width = Math.floor(widest * Math.min(1, (bottom - top) / el.offsetHeight));
    // a narrow phone: the width is the limit, and fewer titles wouldn't make the words any bigger
    if (width * em >= Math.min(least, Math.floor(widest) * em)) break;
  }
  el.style.setProperty('--wb', `${width}px`);
  const height = el.offsetHeight;
  el.style.top = `${Math.round(pop ? top + Math.max(0, bottom - top - height) / 2 : top)}px`;
  const left = Math.round(pop ? HANDLE + 4 + (wide - width) / 2 : p.width - 1.6 * rem() - width);
  el.style.left = `${left}px`;
  // how far it goes to be tucked away, and the room there is at its right when it's out
  const edge = side ? r.left - 8 : p.width;
  el.style.setProperty('--wb-tuck', `${Math.round(edge - (PEEK - HANDLE) - left)}px`);
  el.style.setProperty('--wb-room', `${Math.round(edge - left - width)}px`);
  el.dataset.beside = side ? 'yes' : 'no';
  // the aux cord hangs down to the tape player
  el.style.setProperty('--wb-gap', side ? 0 : `${Math.max(0, Math.round(r.top - el.getBoundingClientRect().bottom))}px`);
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

// pop: a phone, with the box and the tapes side by side (useSlide): side is the one that's in, and
// onSide brings in the other. on: it's playing, for this
// listener.
const WallBox = ({ theme, state, crate, wantCrate, picks, on, canPlay, onPower, onOpen, onKeep, volume, onVolume, pop, side, onSide }) => {
  const box = useRef(null);
  const [slogan, firstPage] = SAYS[theme] || SAYS.classic;
  const { door } = frontOf(theme);
  const [day] = useState(() => dayOf());
  const { note, clear, press, say, busy, where } = picks;

  useLayoutEffect(() => {
    const el = box.current;
    const again = () => fit(el, pop);
    again();
    const sizes = new ResizeObserver(again);
    for (const s of ['radio-body']) if (document.getElementById(s)) sizes.observe(document.getElementById(s));
    const banner = document.querySelector('.sbc-banner');
    if (banner) sizes.observe(banner);
    window.addEventListener('resize', again);
    document.fonts?.ready.then(again);
    return () => { sizes.disconnect(); window.removeEventListener('resize', again); };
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
  const numbers = useMemo(() => crate && new Map(requestMenu(crate, day).map((m) => [m.number, m.song])), [crate, day]);
  const [page, setPage] = useState(0);
  const [way, setWay] = useState(1);
  const at = Math.min(page, pages.length - 1);
  const flip = (by) => {
    wantCrate();
    setWay(by);
    setPage((at + by + pages.length) % pages.length);
  };

  // A letter and then a number is a title here; three numbers are one on the TV.
  const [entry, setEntry] = useState('');
  useEffect(() => {
    if (!entry) return undefined;
    const t = setTimeout(() => setEntry(''), 6000);
    return () => clearTimeout(t);
  }, [entry]);
  const key = (k) => {
    wantCrate();
    clear();
    if (LETTERS.includes(k)) { setEntry(k); return; }
    if (LETTERS.includes(entry[0])) {
      setEntry('');
      const spot = placeOf(entry, k);
      const song = pages[spot.page]?.songs[spot.i];
      if (!song) { say(`Nothing at ${entry}${k}.`); return; }
      setWay(spot.page < at ? -1 : 1);
      setPage(spot.page);
      press(song);
      return;
    }
    const number = entry + k;
    if (number.length < 3) { setEntry(number); return; }
    setEntry('');
    const song = numbers?.get(number);
    if (song) press(song); else say(`Nothing at ${number}.`);
  };
  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.getAttribute('role') === 'slider') return;
    const k = e.key.toUpperCase();
    if (k.length === 1 && (LETTERS.includes(k) || NUMBERS.includes(k))) key(k);
    else if (e.key === 'Escape' && entry) setEntry('');
    else return;
    e.preventDefault();
  };

  // a swipe over the titles turns the page (on phones it goes back to the tapes: the arrows turn it)
  const touch = useRef(null);
  const onTouchEnd = (e) => {
    const dx = e.changedTouches[0].clientX - touch.current;
    if (Math.abs(dx) > 45) { e.preventDefault(); flip(dx < 0 ? 1 : -1); }
  };

  const tucked = pop && side !== 'jukebox';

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
      $lit={on}
      data-power={on ? 'on' : 'off'}
      data-pop={pop ? 'yes' : 'no'}
      onClick={tucked ? () => onSide('jukebox') : undefined}
      aria-label={door}
      onKeyDown={onKeyDown}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') { setOver(true); wantCrate(); } }}
      onPointerLeave={() => setOver(false)}
    >
      {theme === 'pirate' && <><i className="wb-antenna" /><i className="wb-antenna wb-antenna-b" /></>}
      {pop && (
        <button className="wb-handle" type="button" aria-label={tucked ? `Bring in the ${door}` : 'Back to the tapes'} onClick={(e) => { e.stopPropagation(); onSide(tucked ? 'jukebox' : 'tapes'); }}>
          <i aria-hidden="true">{tucked ? '\u25C0\uFE0E' : '\u25B6\uFE0E'}</i><span>{tucked ? door : 'tapes'}</span>
        </button>
      )}
      <div className="wb" inert={tucked}>
        <button className="wb-crown" type="button" title="Look inside: every record there is" aria-label={`Open the ${door}: every record there is`} onClick={onOpen}>
          {theme === 'pirate' && <img src={skull} alt="" />}
          <em>{door}</em>
          {theme === 'pirate' && <span className="wb-dial" aria-hidden="true">{[88, 92, 96, 100, 104, 108].map((n) => <q key={n}>{n}</q>)}</span>}
          <small className="wb-inside">look inside</small>
        </button>
        <div className="wb-led" role="status">
          {entry ? (
            <><small>{LETTERS.includes(entry[0]) ? 'NOW A NUMBER' : 'FROM THE TV'}</small><span>{entry.padEnd(LETTERS.includes(entry[0]) ? 2 : 3, '_')}</span><i>&nbsp;</i></>
          ) : note ? (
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
        <div className="wb-keys" role="group" aria-label="Letters">{[...LETTERS].map((k) => <button key={k} type="button" data-down={entry === k ? 'yes' : 'no'} onClick={() => key(k)}>{k}</button>)}</div>
        <div className="wb-keys wb-numbers" role="group" aria-label="Numbers">{[...NUMBERS].map((k) => <button key={k} type="button" onClick={() => key(k)}>{k}</button>)}</div>
        <NamePlate say={say} />
        <div className="wb-foot">
          <button className="wb-power" type="button" disabled={!canPlay} aria-pressed={on} aria-label={on ? `Turn the ${door} off` : `Turn the ${door} on`} title={on ? 'Off' : 'On: this stops the tape'} onClick={onPower} />
          <small>{!canPlay ? 'off the air' : !on ? 'power on to listen' : line ? `${line} in line` : slogan}</small>
          {now && <button className="wb-keep" type="button" aria-label={`Keep ${state.now.title}, and find it on Spotify`} title="Keep this song" onClick={() => onKeep(state.now.title)}>+</button>}
          <VolumeKnob className="wb-volume" value={volume} onChange={onVolume} />
        </div>
        {theme === 'jelly' && ['a', 'b', 'c', 'd'].map((s) => <i key={s} className={`wb-screw wb-screw-${s}`} />)}
      </div>
      {theme === 'ansi' && <i className="wb-cord" />}
    </Place>
  );
};

// it fades with the page while a tape is in, and stays lit while it's the one playing
const Place = styled.section`
  position: absolute;
  z-index: 12;
  ${(p) => !p.$lit && dimWithPage}
`;

export default WallBox;
