import React, { useEffect, useRef, useState } from 'react';

import { withKeys } from '../../stations';
import { Segment, Sheet } from './parts';

// Spotify's add button: a thin ring with a round-ended plus, in the screen's ink. Once the song
// is on your list the ring fills and the plus becomes a tick.
export const PlusIcon = ({ done }) => (
  <svg width="1.05em" height="1.05em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill={done ? 'currentColor' : 'none'} />
    <path d={done ? 'M7.5 12.5l3 3 6-6.5' : 'M12 7.5v9M7.5 12h9'} stroke={done ? 'var(--screen)' : 'currentColor'} />
  </svg>
);

// Slides up from the radio; a press anywhere else, or Esc, puts it away. The keyboard goes into it
// when it opens, and back to the button that opened it if it would be left nowhere.
const Panel = ({ label, onClose, children }) => {
  const box = useRef(null);
  const [opener] = useState(() => document.activeElement);
  useEffect(() => {
    box.current.focus({ preventScroll: true });
    return () => { if (document.activeElement === document.body) opener?.focus?.({ preventScroll: true }); };
  }, [opener]);
  useEffect(() => {
    // the button that opened it closes it by itself
    const onDown = (e) => { if (!box.current?.contains(e.target) && !e.target.closest?.('[aria-expanded="true"]')) onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  return <Sheet ref={box} className="sbc-sheet" role="dialog" tabIndex={-1} aria-label={label}>{children}</Sheet>;
};

// What the station played before this song, each with its own plus.
export const RecentPanel = ({ track, member, isLiked, onKeep, onClose }) => (
  <Panel label="Recently played" onClose={onClose}>
    <h2>Before this</h2>
    {/* the role: Safari doesn't call a list without bullets a list */}
    <ol role="list">
      {withKeys(track.recent).map(({ title, key }) => (
        <li key={key}>
          <span>{title}</span>
          <Segment type="button" aria-label={`${member ? 'Keep' : 'Find'} ${title}${member ? '' : ' on Spotify'}`} onClick={() => onKeep(title)}>
            <PlusIcon done={isLiked(title)} />
          </Segment>
        </li>
      ))}
    </ol>
    <p>
      {member
        ? <a href="https://vip.softboys.club/#liked" target="_blank" rel="noopener noreferrer">Your liked songs</a>
        : <><a href="/join/" target="_blank" rel="noopener noreferrer">Join the club</a> and + keeps your songs on a list.</>}
    </p>
  </Panel>
);

// While casting: where it's playing, what, and the way to stop.
export const CastPanel = ({ speaker, station, song, onStop, onClose }) => (
  <Panel label="Casting" onClose={onClose}>
    <h2>Casting to {speaker}</h2>
    <p>{station ? <>{station}{song && song !== station && <><br />{song}</>}</> : 'No tape in the radio.'}</p>
    <button className="sheet-action" type="button" onClick={onStop}>Stop casting</button>
  </Panel>
);
