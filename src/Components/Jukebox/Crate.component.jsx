import React, { useEffect, useMemo, useRef, useState } from 'react';
import { JOIN, frontOf, keepPick, loadStories, search } from '../../jukebox';
import { useMember } from '../../member';
import Cover from './Cover.component';
import Book from './Book.component';
import useMedia from '../../useMedia';
import { NUMBERS, numberOf } from '../../menu';

// Crate Brain: the inside of the jukebox, full screen. A CD jukebox of the early nineties: a lit window with
// the pages of covers (Book), a strip with a display, number keys and two red buttons that turn the
// pages, and a second window with the discs, what's on and who's in line. Press + on a song, or its
// record's number and then its own, and it goes in line for everyone. It's the same machine behind every
// wall box, in the skin's own materials: themes/jukebox.css.

const clock = (secs) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
const full = (song) => (song.artist ? `${song.artist} - ${song.title}` : song.title);
const KINDS = 12;  // kinds of music shown before the button: the ones with the most records

// The + on a song, or where it already is.
const Pick = ({ song, state, busy, onPick, onBack }) => {
  const { user } = useMember();
  const mine = (p) => p && p.code === song.code && p.by && p.by === user?.username;
  const waiting = state?.next.find((p) => p.code === song.code);
  const on = state?.now?.code === song.code;
  if (mine(waiting) || (on && mine(state.now))) {
    return <button className="sbc-crate-pick" data-in="mine" type="button" disabled={busy} title="Take it back" aria-label={`Take ${full(song)} back`} onClick={() => onBack(song)}>&minus;</button>;
  }
  if (on) return <span className="sbc-crate-where">on now</span>;
  if (waiting) return <span className="sbc-crate-where">in line</span>;
  return <button className="sbc-crate-pick" type="button" disabled={busy || !state} title="Put it in line" aria-label={`Put ${full(song)} in line`} onClick={() => onPick(song)}>+</button>;
};

const Song = ({ song, onOpen, note, number, ...pick }) => (
  <li className="sbc-crate-song">
    {number && <span className="sbc-crate-number">{String(number).padStart(2, '0')}</span>}
    <button className="sbc-crate-title" type="button" onClick={() => onOpen(song)} title="What goes well after it">
      <b>{song.title}</b>
      {song.artist && <span>{song.artist}</span>}
      {note && <em>{note}</em>}
    </button>
    <span className="sbc-crate-facts">{[song.bpm > 0 && `${song.bpm} bpm`, song.key, clock(song.secs)].filter(Boolean).join(' · ')}</span>
    <Pick song={song} {...pick} />
  </li>
);

const OnNow = ({ state, crate, playing, canPlay, onPlay, onOpen, pick }) => {
  const { user } = useMember();
  const { now } = state;
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  if (!now) return <p className="sbc-crate-quiet">Warming up. The first song starts in a moment.</p>;
  const song = crate?.song.get(now.code);
  const at = Math.min(now.secs, Math.max(0, (Date.now() - now.at) / 1000));
  return (
    <div className="sbc-crate-now">
      <button className="sbc-crate-open" type="button" disabled={!song} aria-label={`Open ${now.title}`} onClick={() => onOpen(song)}><Cover record={song?.record || { title: now.title }} /></button>
      <div>
        <p className="sbc-crate-name">{song?.title || now.title}</p>
        {song?.artist && <p>{song.artist}</p>}
        <p className="sbc-crate-by">{now.by ? <>picked by <b>{now.by}</b></> : 'Crate Brain picked this one'}</p>
      </div>
      <div className="sbc-crate-time"><progress max={now.secs} value={at} aria-label="How far the song is" /><span>{clock(at)} / {clock(now.secs)}</span></div>
      <div className="sbc-crate-keys">
        <button type="button" className="sbc-crate-play" disabled={!canPlay} onClick={onPlay}>{playing ? 'Pause' : 'Listen'}</button>
        {song && now.by && now.by === user?.username && <Pick song={song} {...pick} />}
      </div>
    </div>
  );
};

const Line = ({ state, crate, user, onOpen, pick }) => (
  <>
    <h3>in line</h3>
    {state.next.length === 0 && (
      <p className="sbc-crate-quiet">
        {state.now?.by === null ? 'Nobody. Pick a song and it comes on right away.' : 'Nobody. The next pick plays after this song.'} Until then Crate Brain follows each song with one that mixes well out of it.
      </p>
    )}
    <ol className="sbc-crate-line">
      {state.next.map((p) => {
        const song = crate?.song.get(p.code);
        return (
          <li key={p.code}>
            <button className="sbc-crate-title" type="button" disabled={!song} onClick={() => onOpen(song)}><b>{song?.title || p.title}</b>{song?.artist && <span>{song.artist}</span>}<em>{p.by}</em></button>
            {song && p.by === user?.username && <Pick song={song} {...pick} />}
          </li>
        );
      })}
    </ol>
  </>
);

const Record = ({ record, song, onOpen, onBackOut, pick }) => {
  const [stories, setStories] = useState(null);
  useEffect(() => {
    let alive = true;
    loadStories().then((s) => { if (alive) setStories(s); }, () => {});
    return () => { alive = false; };
  }, []);
  const about = stories?.[record.id] || {};
  const facts = [record.year, record.label, about.place, record.scene].filter(Boolean);
  return (
    <article className="sbc-crate-record">
      <button className="sbc-crate-back" type="button" onClick={onBackOut}>&larr; back</button>
      <div className="sbc-crate-head">
        <Cover record={record} />
        <div>
          <h3><span className="sbc-crate-number">{numberOf(record)}</span> {record.title}</h3>
          <p className="sbc-crate-artist">{record.artist}</p>
          <p className="sbc-crate-facts">{facts.join(' · ')}</p>
        </div>
      </div>
      {song && (
        <section className="sbc-crate-after">
          <h4>goes well after &ldquo;{song.title}&rdquo;</h4>
          {song.next.length === 0 && <p className="sbc-crate-quiet">Crate Brain has nothing that mixes out of this one.</p>}
          <ul>{song.next.slice(0, 6).map((s) => <Song key={s.code} song={s} onOpen={onOpen} {...pick} />)}</ul>
        </section>
      )}
      <ul>{record.songs.map((s, i) => <Song key={s.code} number={i + 1} song={s} note={about.notes?.[s.code]} onOpen={onOpen} {...pick} />)}</ul>
      {about.story && <div className="sbc-crate-story">{about.story.split(/\n+/).map((p) => <p key={p}>{p}</p>)}</div>}
      {about.people?.length > 0 && (
        <dl className="sbc-crate-people">
          {about.people.map(([role, who], i) => [who].flat().filter(Boolean).length > 0 && <div key={`${role}${i}`}><dt>{role}</dt><dd>{[who].flat().join(', ')}</dd></div>)}
        </dl>
      )}
      {about.samples?.length > 0 && <><h4>samples</h4><ul className="sbc-crate-notes">{about.samples.map((s) => <li key={s}>{s}</li>)}</ul></>}
      {about.sources?.length > 0 && (
        <p className="sbc-crate-sources">Read at {about.sources.slice(0, 6).map((u, i) => <React.Fragment key={u}>{i > 0 && ', '}<a href={u} target="_blank" rel="noopener noreferrer">{new URL(u).hostname.replace(/^www\./, '')}</a></React.Fragment>)}</p>
      )}
    </article>
  );
};

const Kinds = ({ crate, shelf, setShelf }) => {
  const [all, setAll] = useState(false);
  const most = useMemo(() => new Set([...crate.shelves].sort((a, b) => b.records.length - a.records.length).slice(0, KINDS).map((s) => s.name)), [crate]);
  return (
    <div className="sbc-crate-shelves" role="group" aria-label="Kinds of music" data-all={all ? 'yes' : 'no'}>
      <button type="button" aria-pressed={!shelf} onClick={() => setShelf(null)}>everything</button>
      {crate.shelves.filter((s) => all || most.has(s.name) || s.name === shelf).map((s) => <button key={s.name} type="button" aria-pressed={shelf === s.name} onClick={() => setShelf(s.name)}>{s.name}</button>)}
      <button type="button" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'fewer kinds' : `all ${crate.shelves.length} kinds`}</button>
    </div>
  );
};

// the cards beside the pages
const HowTo = ({ again }) => (
  <div className="sbc-howto" aria-hidden={again ? 'true' : undefined}>
    <p><b>how to pick a song</b>1. press the record&rsquo;s number<br />2. press the song&rsquo;s number</p>
    <p><b>welcome to your jukebox!</b><em>soft boys club</em></p>
    <p><em>free play!</em></p>
  </div>
);
const Discs = ({ on }) => <div className="sbc-discs" data-on={on ? 'yes' : 'no'} aria-hidden="true"><b />{Array.from({ length: 20 }, (_, i) => <i key={i} style={{ '--n': i }} />)}</div>;

// a phone, either way up: the machine is taller than the screen, and scrolls
const STACKED = '(max-width: 799px), (orientation: portrait), (max-height: 560px)';

// playing: the jukebox is on, for this listener. canPlay: it's on the air. onPlay: listen or pause.
const Crate = ({ theme, state, crate, failed, load, picks, playing, canPlay, onPlay, onClose }) => {
  const dialog = useRef(null), browse = useRef(null);
  const { door, front } = frontOf(theme);
  const { user, busy, note, say, clear, press, pick: onPick, back: onBack } = picks;
  const stacked = useMedia(STACKED);
  const [text, setText] = useState('');
  const [shelf, setShelfNow] = useState(null);
  // the record the open page starts at
  const [first, setFirst] = useState(0);
  const setShelf = (name) => { setTrail([]); setText(''); setFirst(0); setShelfNow(name); };
  // the record that's open and the song picked out on it, and the ones before it
  const [trail, setTrail] = useState([]);

  useEffect(() => { dialog.current.showModal(); }, []);

  const found = useMemo(() => (crate && text.trim() ? search(crate, text) : null), [crate, text]);
  const go = (next) => { setTrail(next); browse.current?.scrollTo(0, 0); };
  const openSong = (song) => { setText(''); go([...trail, { record: song.record, song }]); };
  const openRecord = (record) => go([...trail, { record }]);
  const at = trail.at(-1);
  const pick = { state, busy, onPick, onBack };
  const backOut = () => go(trail.slice(0, -1));
  // the pages that are open, from the book
  const [nav, setNav] = useState(null);

  // A record's number opens it, and then a song's puts that in line: 130, 04.
  const [entry, setEntry] = useState('');
  useEffect(() => setEntry(''), [at?.record]);
  const digit = (k) => {
    clear();
    if (found) { setText(''); go([]); }   // a number while searching starts over from the pages
    const on = found ? null : at;
    if (k === 'C') { if (entry) setEntry(''); else if (on) backOut(); return; }
    const typed = entry + k;
    if (typed.length < (on ? 2 : 3)) { setEntry(typed); return; }
    setEntry('');
    if (on) {
      const song = on.record.songs[Number(typed) - 1];
      if (song) press(song); else say(`There is no song ${typed} on this record.`);
    } else {
      const record = crate?.records.find((r) => numberOf(r) === typed);
      setText('');
      if (record) openRecord(record); else say(`There is no record ${typed}.`);
    }
  };
  const onKeyDown = (e) => {
    if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey || !(e.key.length === 1 && NUMBERS.includes(e.key))) return;
    e.preventDefault();
    digit(e.key);
  };

  const reading = !!found || !!at;   // words behind the glass, not pages
  const records = useMemo(() => crate && (shelf ? crate.shelves.find((s) => s.name === shelf).records : crate.records), [crate, shelf]);

  return (
    <dialog className="sbc-crate" data-front={front} ref={dialog} aria-label={door} onKeyDown={onKeyDown} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="sbc-cd">
        <div className="sbc-cd-top">
          <h2><i aria-hidden="true" /><span>{door}</span><i aria-hidden="true" /></h2>
          <small>Crate Brain inside</small>
          <input type="search" value={text} placeholder="Artist, song or record" aria-label="Search the crates" onChange={(e) => { setText(e.target.value); browse.current?.scrollTo(0, 0); }} />
          <button className="sbc-crate-close" type="button" onClick={onClose}>Close</button>
        </div>
        {crate && <Kinds crate={crate} shelf={shelf} setShelf={setShelf} />}
        <p className="sbc-crate-note" role="status" data-show={note ? 'yes' : 'no'}>
          {note?.text} {note?.join && <a href={JOIN} onClick={() => keepPick(note.join)}>Join or log in</a>}
        </p>
        <div className="sbc-cd-window" data-shows={reading ? 'words' : 'pages'}>
          {!crate && !failed && <p className="sbc-crate-quiet">Pulling the crates out...</p>}
          {failed && <p className="sbc-crate-quiet">The crates didn&rsquo;t come. <button type="button" className="sbc-crate-more" onClick={load}>Try again</button></p>}
          {crate && (reading ? (
            <div className="sbc-crate-browse" ref={browse}>
              {found ? (
                <>
                  <h3>{found.length === 0 ? 'nothing by that name' : `${found.length === 60 ? 'the first 60' : found.length} found`}</h3>
                  <ul>{found.map((s) => <Song key={s.code} song={s} onOpen={openSong} {...pick} />)}</ul>
                </>
              ) : <Record key={at.record.id} record={at.record} song={at.song} onOpen={openSong} onBackOut={backOut} pick={pick} />}
            </div>
          ) : (
            <>
              <HowTo />
              <Book records={records} first={first} setFirst={setFirst} onOpen={openRecord} stacked={stacked} setNav={setNav} />
              <HowTo again />
            </>
          ))}
        </div>
        <div className="sbc-cd-strip">
          <p className="sbc-cd-led" role="status">{entry
            ? (at ? `${numberOf(at.record)} song ${entry.padEnd(2, '_')}` : `record ${entry.padEnd(3, '_')}`)
            : found ? `${found.length} found` : at ? `${numberOf(at.record)} song __` : nav?.words || ' '}</p>
          <div className="sbc-cd-keys" role="group" aria-label="Number keys">
            {[...NUMBERS].map((k) => <button key={k} type="button" onClick={() => digit(k)}>{k}</button>)}
            <button type="button" aria-label="Clear" onClick={() => digit('C')}>C</button>
          </div>
          <div className="sbc-cd-turn">
            <button type="button" aria-label={reading ? 'Back to the pages' : 'Turn the page back'} disabled={!reading && !nav?.back} onClick={reading ? () => { setText(''); go([]); } : nav?.back}>&#9664;&#xFE0E;</button>
            <button type="button" aria-label="Turn the page" disabled={reading || !nav?.on} onClick={nav?.on}>&#9654;&#xFE0E;</button>
          </div>
        </div>
        <div className="sbc-cd-panel">
          <Discs on={playing} />
          <section className="sbc-cd-now">
            <h3>{state?.now ? 'on now' : 'the live tape'}</h3>
            {state === undefined && <p className="sbc-crate-quiet">Tuning in...</p>}
            {state === null && <p className="sbc-crate-quiet">It&rsquo;s off right now. You can still flip through the records.</p>}
            {state && <OnNow state={state} crate={crate} playing={playing} canPlay={canPlay} onPlay={onPlay} onOpen={openSong} pick={pick} />}
          </section>
          <section className="sbc-cd-line">{state && <Line state={state} user={user} crate={crate} onOpen={openSong} pick={pick} />}</section>
          <section className="sbc-cd-next">
            <h3>goes well next</h3>
            {crate && state && <ul>{state.goesWell.map((g) => crate.song.get(g.code)).filter(Boolean).map((s) => <Song key={s.code} song={s} onOpen={openSong} {...pick} />)}</ul>}
          </section>
        </div>
      </div>
    </dialog>
  );
};

export default Crate;
