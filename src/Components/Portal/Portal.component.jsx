import React, { useMemo, useState } from 'react';

// components
import PileTape, { BlankTape } from '../Cassette/PileTape.component';
import { PlusIcon } from '../Radio/Panels.component';
import { usePioneerLink } from '../Header.component';
import { withKeys } from '../../stations';

// what it shows
import { about, genres, justPlayed } from './lists';
import { songKey, useMember } from '../../member';
import { spotifySearch } from '../../spotify';
import pioneer from '../../Images/portal-oil.png';

// The portal: a full page of what the club is playing. Player owns the loaded tape and the radio;
// this only shows them, and asks the radio (controls) to play, skip or find a song. How it looks
// is in themes/portal.css.

// each station has a drop of oil in its own color, the same everywhere on the page
const COLORS = ['pink', 'amber', 'mint', 'violet', 'sky', 'coral', 'lime'];
const nameOf = (station) => station.station || 'Mystery Tape';
const MORE = 14;   // songs in "just played" before (and with every press of) the button

const Box = ({ name, title, children }) => (
  <section className={`sbc-portal-box sbc-portal-${name}`} aria-labelledby={`portal-${name}`}>
    <h2 id={`portal-${name}`}>{title}</h2>
    {children}
  </section>
);

const Genres = ({ of, max }) => {
  const list = genres(of.genre).slice(0, max);
  return list.length > 0 && <span className="sbc-portal-genres">{list.map((g) => <span key={g}>{g}</span>)}</span>;
};

// Finds a song on Spotify, and keeps it on a member's list, like the plus on the radio's screen.
const Find = ({ title, station, controls, children }) => {
  const { user, liked } = useMember();
  if (!spotifySearch(title)) return null;
  const label = user ? `Keep ${title} on your list and find it on Spotify` : `Find ${title} on Spotify`;
  return (
    <button className="sbc-portal-find" type="button" aria-label={label} title={label} onClick={() => controls.current?.keep(title, 'portal', nameOf(station))}>
      <PlusIcon done={liked.has(songKey(title))} />
      {children}
    </button>
  );
};

// One station on the pile: its tape, and what's on it. The tape is the button; the words beside
// it work for a pointer too (on a touch screen the whole row does, so a swipe can scroll).
const Station = ({ track, index, color, loaded, loadTape, constraintsRef }) => (
  <li
    className="sbc-portal-station"
    data-color={color}
    data-loaded={loaded ? 'yes' : 'no'}
    onClick={(e) => { if (e.detail === 0 || !e.target.closest('.sbc-pile-tape')) loadTape(track); }}
  >
    {loaded
      ? <div className="sbc-portal-gap"><span>in the player</span></div>
      : <PileTape index={index} track={track} constraintsRef={constraintsRef} activeTrack={null} setActiveTrack={loadTape} />}
    <div className="sbc-portal-words">
      <p className="sbc-portal-song">{track.title || nameOf(track)}</p>
      <Genres of={track} max={3} />
      {about(track) && <p className="sbc-portal-about">{about(track)}</p>}
    </div>
  </li>
);

const Pile = ({ tracks, blanks, activeTrack, colorOf, loadTape, constraintsRef }) => (
  <Box name="pile" title="on the pile">
    {tracks === null && (
      <ul aria-label="Looking for stations">
        {Array.from({ length: blanks }, (_, i) => <li className="sbc-portal-station" key={i}><BlankTape index={i} /></li>)}
      </ul>
    )}
    {tracks?.length === 0 && (
      <p className="sbc-portal-quiet">Nobody is on the air right now. Leave the page open: a tape turns up here as soon as a station starts.</p>
    )}
    {tracks?.length > 0 && (
      <ul>
        {tracks.map((t, i) => (
          <Station key={t.id} track={t} index={i} color={colorOf(t)} loaded={t.id === activeTrack?.id} loadTape={loadTape} constraintsRef={constraintsRef} />
        ))}
      </ul>
    )}
  </Box>
);

// the tape in the radio, as a page of its own
const Loaded = ({ track, color, offAir, radio, controls }) => {
  const { phase, skippable, waiting } = radio;
  const on = phase !== 'idle';
  return (
    <div className="sbc-portal-loaded" data-color={color}>
      <h3>{nameOf(track)}</h3>
      <Genres of={track} />
      {about(track) && <p className="sbc-portal-about">{about(track)}</p>}
      <div className="sbc-portal-onnow">
        <p className="sbc-portal-label">{offAir ? 'off the air' : 'on now'}</p>
        <p className="sbc-portal-title">
          {offAir ? 'This station has stopped. The tape stays in, in case it comes back.' : track.title || "The station isn't saying what this one is."}
        </p>
        <div className="sbc-portal-keys">
          <button className="sbc-portal-play" type="button" onClick={() => (on ? controls.current?.pause() : controls.current?.play())}>
            {on ? 'Pause' : 'Play'}
          </button>
          {!offAir && <Find title={track.title} station={track} controls={controls}>Find on Spotify</Find>}
          {skippable && !offAir && (
            <button className="sbc-portal-next" type="button" disabled={waiting} title="Next song, for everyone listening" onClick={() => controls.current?.next()}>
              {waiting ? 'Skipped' : 'Next song'}
            </button>
          )}
        </div>
      </div>
      {track.recent.length > 0 && (
        <>
          <p className="sbc-portal-label">before this</p>
          <ol className="sbc-portal-earlier">
            {withKeys(track.recent).map(({ title, key }) => (
              <li key={key}>
                <span>{title}</span>
                <Find title={title} station={track} controls={controls}>find</Find>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
};

const Empty = ({ quiet }) => (
  <div className="sbc-portal-empty">
    <div className="sbc-portal-disc" aria-hidden="true" />
    <div>
      <h3>{quiet ? 'All quiet' : 'Load a tape'}</h3>
      {quiet ? <p>The player is ready when a station is.</p> : (
        <ol>
          <li>Pick one off the pile, or drag it over</li>
          <li>Press play on the radio</li>
          <li>Watch the oil start to turn</li>
        </ol>
      )}
    </div>
  </div>
);

const Played = ({ tracks, activeTrack, colorOf, loadTape, controls }) => {
  const [shown, setShown] = useState(MORE);
  const rows = useMemo(() => justPlayed(tracks || []), [tracks]);
  return (
    <Box name="played" title="just played">
      {rows.length === 0 && <p className="sbc-portal-quiet">{tracks === null ? 'Asking the stations...' : 'Nothing yet. Songs land here when they finish.'}</p>}
      <ul>
        {rows.slice(0, shown).map(({ key, title, station }) => (
          <li key={key} data-color={colorOf(station)}>
            <div>
              <p className="sbc-portal-song">{title}</p>
              <button
                className="sbc-portal-from"
                type="button"
                aria-label={`Load the ${nameOf(station)} tape`}
                title={`Load the ${nameOf(station)} tape`}
                aria-pressed={station.id === activeTrack?.id}
                onClick={() => loadTape(station)}
              >
                {genres(station.genre)[0] || nameOf(station)}
              </button>
            </div>
            <Find title={title} station={station} controls={controls} />
          </li>
        ))}
      </ul>
      {rows.length > shown && <button className="sbc-portal-more" type="button" onClick={() => setShown(shown + MORE)}>More songs</button>}
    </Box>
  );
};

const Archive = () => {
  const { href, member } = usePioneerLink();
  return (
    <Box name="archive" title="browse the archive">
      <a href={href}>
        <img src={pioneer} alt="" />
        <span className="sbc-portal-about">Pioneer is the club&rsquo;s own library of albums, with a player. It&rsquo;s for members.</span>
        <b>{member ? 'Go in' : 'Join or log in'}</b>
      </a>
    </Box>
  );
};

const Portal = ({ tracks, blanks, activeTrack, offAir, radio, controls, loadTape, constraintsRef }) => {
  const colorOf = (t) => COLORS[Math.max(0, (tracks || []).findIndex((s) => s.id === t.id)) % COLORS.length];
  const shared = { tracks, activeTrack, colorOf, loadTape, controls };
  return (
    <div className="sbc-portal-page">
      <div className="sbc-portal-main">
        <Pile {...shared} blanks={blanks} constraintsRef={constraintsRef} />
        <Box name="now" title="in the player">
          {activeTrack
            ? <Loaded track={activeTrack} color={colorOf(activeTrack)} offAir={offAir} radio={radio} controls={controls} />
            : <Empty quiet={tracks?.length === 0} />}
        </Box>
      </div>
      <div className="sbc-portal-side">
        <Played {...shared} />
        <Archive />
      </div>
    </div>
  );
};

export default Portal;
