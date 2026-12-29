import React from 'react';
import useJukebox from './useJukebox';
import { Jukebox } from './Art.component';
import NamePlate from './NamePlate.component';

// The jukebox standing in the portal: press it to go inside. Beside it what's on, and who's in line.
const PortalBox = ({ onOpen, hidden }) => {
  // not asked twice: while Crate Brain is open it does its own asking
  const { state } = useJukebox(!hidden, 10000);
  const now = state?.now;
  return (
    <section className="sbc-portal-box sbc-portal-jukebox" aria-labelledby="portal-jukebox">
      <h2 id="portal-jukebox">the jukebox</h2>
      <button className="sbc-portal-machine" type="button" aria-label="Open the jukebox" onClick={onOpen}><Jukebox /></button>
      <div>
        <p className="sbc-portal-label">{now ? 'on now' : 'one live tape, picked by the club'}</p>
        <p className="sbc-portal-title">{now ? now.title : state === null ? 'The jukebox is off right now.' : 'Pick a song and everyone hears it.'}</p>
        {now && <p className="sbc-portal-about">{now.by ? `picked by ${now.by}` : 'picked by Crate Brain, until somebody else does'}</p>}
        {state?.next.length > 0 && (
          <ol className="sbc-portal-line">{state.next.slice(0, 3).map((p) => <li key={p.code}><b>{p.by}</b> {p.title}</li>)}</ol>
        )}
        {state?.next.length > 3 && <p className="sbc-portal-about">and {state.next.length - 3} more in line</p>}
        <div className="sbc-portal-keys"><button className="sbc-portal-play" type="button" onClick={onOpen}>{state ? 'Pick a song' : 'Look inside'}</button></div>
      </div>
      <NamePlate />
    </section>
  );
};

export default PortalBox;
