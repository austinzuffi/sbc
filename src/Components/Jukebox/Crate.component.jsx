import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { JOIN, frontOf, keepPick, keptPick, loadCrate, loadStories, pickSong, search, takeBack } from '../../jukebox';
import { useMember } from '../../member';
import useJukebox from './useJukebox';
import Art from './Art.component';

// Crate Brain: the inside of the jukebox, the same behind every front. On one side what's on and who's
// in line, on the other every record there is. Press + on a song and it goes in line for everyone.
// How it looks is in themes/jukebox.css.

const clock = (secs) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
const full = (song) => (song.artist ? `${song.artist} - ${song.title}` : song.title);
const MORE = 90;   // records shown before (and with every press of) the button
const KINDS = 12;  // kinds of music shown before the button: the ones with the most records

const Cover = ({ record }) => (record?.cover
  ? <img className="sbc-crate-cover" src={record.cover} alt="" loading="lazy" />
  // no picture: a plain sleeve with its name on
  : <span className="sbc-crate-cover sbc-crate-sleeve" aria-hidden="true"><b>{record?.title}</b><i>{record?.artist}</i></span>);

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

const Song = ({ song, onOpen, note, ...pick }) => (
  <li className="sbc-crate-song">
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
          <h3>{record.title}</h3>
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
      <ul>{record.songs.map((s) => <Song key={s.code} song={s} note={about.notes?.[s.code]} onOpen={onOpen} {...pick} />)}</ul>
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

const Records = ({ crate, shelf, setShelf, onOpen }) => {
  const [shown, setShown] = useState(MORE);
  useEffect(() => setShown(MORE), [shelf]);
  const [allKinds, setAllKinds] = useState(false);
  const most = useMemo(() => new Set([...crate.shelves].sort((a, b) => b.records.length - a.records.length).slice(0, KINDS).map((s) => s.name)), [crate]);
  const records = shelf ? crate.shelves.find((s) => s.name === shelf).records : crate.records;
  return (
    <>
      <div className="sbc-crate-shelves" role="group" aria-label="Kinds of music">
        <button type="button" aria-pressed={!shelf} onClick={() => setShelf(null)}>everything</button>
        {crate.shelves.filter((s) => allKinds || most.has(s.name) || s.name === shelf).map((s) => <button key={s.name} type="button" aria-pressed={shelf === s.name} onClick={() => setShelf(s.name)}>{s.name}</button>)}
        <button type="button" aria-expanded={allKinds} onClick={() => setAllKinds(!allKinds)}>{allKinds ? 'fewer kinds' : `all ${crate.shelves.length} kinds`}</button>
      </div>
      <ul className="sbc-crate-records">
        {records.slice(0, shown).map((r) => (
          <li key={r.id}><button type="button" onClick={() => onOpen(r)}><Cover record={r} /><b>{r.title}</b><span>{r.artist}</span></button></li>
        ))}
      </ul>
      {records.length > shown && <button className="sbc-crate-more" type="button" onClick={() => setShown(shown + MORE)}>More records</button>}
    </>
  );
};

// playing: the jukebox is on in the radio. canPlay: its tape is on the air. onPlay: listen or pause.
const Crate = ({ theme, playing, canPlay, onPlay, onClose }) => {
  const dialog = useRef(null), browse = useRef(null);
  const { door, front } = frontOf(theme);
  const { user } = useMember();
  const { state, askSoon } = useJukebox(true);
  const [crate, setCrate] = useState(null);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState('');
  const [shelf, setShelf] = useState(null);
  // the record that's open and the song picked out on it, and the ones before it
  const [trail, setTrail] = useState([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);   // { text, join }

  useEffect(() => { dialog.current.showModal(); }, []);
  const load = useCallback(() => {
    setFailed(false);
    loadCrate().then(setCrate, () => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const send = useCallback(async (what, words) => {
    setBusy(true);
    try {
      await what();
      setNote({ text: words });
      askSoon();
    } catch (e) {
      setNote({ text: /^\d+$|fetch/i.test(e.message) ? "That didn't go through. Try again?" : e.message });
    }
    setBusy(false);
  }, [askSoon]);
  const onPick = (song) => {
    if (user) send(() => pickSong(song.code), `${song.title} is in line.`);
    else setNote({ text: `Members pick the songs. Join, it's free, and ${song.title} goes in line.`, join: song });
  };
  const onBack = (song) => send(() => takeBack(song.code), `${song.title} is out.`);

  // back from joining: the song they picked before goes in line now
  useEffect(() => {
    if (!user) return;
    const kept = keptPick();
    if (kept) send(() => pickSong(kept.code), `You're in. ${kept.title} is in line.`);
  }, [user, send]);

  const found = useMemo(() => (crate && text.trim() ? search(crate, text) : null), [crate, text]);
  const go = (next) => { setTrail(next); browse.current?.scrollTo(0, 0); };
  const openSong = (song) => { setText(''); go([...trail, { record: song.record, song }]); };
  const openRecord = (record) => go([...trail, { record }]);
  const at = trail.at(-1);
  const pick = { state, busy, onPick, onBack };

  return (
    <dialog className="sbc-crate" data-front={front} ref={dialog} aria-label={door} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="sbc-crate-top">
        <span className="sbc-crate-art"><Art front={front} /></span>
        <h2>{door}<small>Crate Brain inside</small></h2>
        <input type="search" value={text} placeholder="Artist, song or record" aria-label="Search the crates" onChange={(e) => { setText(e.target.value); browse.current?.scrollTo(0, 0); }} />
        <button className="sbc-crate-close" type="button" onClick={onClose}>Close</button>
      </div>
      <p className="sbc-crate-note" role="status" data-show={note ? 'yes' : 'no'}>
        {note?.text} {note?.join && <a href={JOIN} onClick={() => keepPick(note.join)}>Join or log in</a>}
      </p>
      <div className="sbc-crate-body">
        <aside>
          <h3>{state?.now ? 'on now' : 'the live tape'}</h3>
          {state === undefined && <p className="sbc-crate-quiet">Tuning in...</p>}
          {state === null && <p className="sbc-crate-quiet">It&rsquo;s off right now. You can still flip through the records.</p>}
          {state && (
            <>
              <OnNow state={state} crate={crate} playing={playing} canPlay={canPlay} onPlay={onPlay} onOpen={openSong} pick={pick} />
              <Line state={state} user={user} crate={crate} onOpen={openSong} pick={pick} />
              {crate && state.goesWell.length > 0 && (
                <>
                  <h3>would go well next</h3>
                  <ul className="sbc-crate-after-now">{state.goesWell.map((g) => crate.song.get(g.code)).filter(Boolean).map((s) => <Song key={s.code} song={s} onOpen={openSong} {...pick} />)}</ul>
                </>
              )}
            </>
          )}
        </aside>
        <div className="sbc-crate-browse" ref={browse}>
          {!crate && !failed && <p className="sbc-crate-quiet">Pulling the crates out...</p>}
          {failed && <p className="sbc-crate-quiet">The crates didn&rsquo;t come. <button type="button" className="sbc-crate-more" onClick={load}>Try again</button></p>}
          {found && (
            <>
              <h3>{found.length === 0 ? 'nothing by that name' : `${found.length === 60 ? 'the first 60' : found.length} found`}</h3>
              <ul>{found.map((s) => <Song key={s.code} song={s} onOpen={openSong} {...pick} />)}</ul>
            </>
          )}
          {crate && !found && (at
            ? <Record key={at.record.id} record={at.record} song={at.song} onOpen={openSong} onBackOut={() => go(trail.slice(0, -1))} pick={pick} />
            : <Records crate={crate} shelf={shelf} setShelf={setShelf} onOpen={openRecord} />)}
        </div>
      </div>
    </dialog>
  );
};

export default Crate;
