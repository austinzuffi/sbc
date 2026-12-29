import React, { useCallback, useEffect, useRef, useState } from 'react';

// components
import Radio from '../Radio/Radio.component';
import PileTape, { BlankTape } from '../Cassette/PileTape.component';
import Disco, { discoBallBottom } from '../Disco/Disco.component';
import TV from '../TV/TV.component';
import TapeSunset from '../TapeSunset.component';
import Portal from '../Portal/Portal.component';
import Crate from '../Jukebox/Crate.component';

import { MOUNT } from '../../jukebox';

// libraries
import styled from 'styled-components';
import './Player.css';

// the TV only fits beside the radio on a wide, landscape screen
const WIDE = '(min-width: 1000px) and (orientation: landscape)';
// same phone rule as the rest of the site
const PHONE = '(max-width: 799px), (orientation: portrait)';
const useMedia = (q) => {
  const [on, setOn] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const query = window.matchMedia(q);
    const onChange = () => setOn(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [q]);
  return on;
};

// How many tapes the pile had last time, so the blank ones shown while loading match it.
const COUNT_KEY = 'sbc.tapes';
const lastCount = () => {
  try {
    const n = parseInt(localStorage.getItem(COUNT_KEY), 10);
    return n >= 1 && n <= 12 ? n : 5;
  } catch {
    return 5;
  }
};

// portal: the full-page layout. The radio and the TV keep their place in the tree in both, so the
// music goes on when the layout changes. crayons: the portal keeps them with the machines.
// crate: the jukebox is open over the page (App).
const Player = ({ tracks, channels, portal, crayons, theme, crate, openCrate, closeCrate }) => {
  const wideScreen = useMedia(WIDE);
  const phone = useMedia(PHONE);
  const constraintsRef = useRef(null);
  // the tape as it was when it was loaded
  const [loaded, setLoaded] = useState(null);
  const [spinTheBall, setSpinTheBall] = useState(false);
  // what the portal's own buttons need: the radio's state, and its functions
  const [radio, setRadio] = useState({ phase: 'idle', skippable: false, waiting: false });
  const controls = useRef(null);
  // on phones, the space the tape pile gets: { top, bottom } in px inside the player
  const [room, setRoom] = useState(null);

  // The loaded tape's latest details (song title) from the station list. If its station has
  // gone off air it stays in the radio, which keeps trying to tune back in.
  const live = loaded && tracks ? tracks.find((t) => t.id === loaded.id) : null;
  const activeTrack = loaded ? (live || loaded) : null;
  const offAir = !!loaded && Array.isArray(tracks) && !live;
  const isLoaded = activeTrack !== null;

  // On a phone the pile is centred in the space between the banner and the radio, however tall
  // the screen (or its zoom) makes that. Once a tape is loaded the disco ball comes down from
  // the top, so the pile starts below where the ball stops. Wide screens keep the pile at the
  // top: the ball hangs off to the left there.
  useEffect(() => {
    if (!phone || portal) { setRoom(null); return undefined; }
    const measure = () => {
      const player = constraintsRef.current;
      const radio = document.getElementById('radio-body');
      if (!player || !radio) return;
      const p = player.getBoundingClientRect();
      const banner = document.querySelector('.sbc-banner');
      const belowBanner = (banner ? banner.getBoundingClientRect().bottom - p.top : 0) + 16;
      const belowBall = isLoaded ? discoBallBottom(p.height) + 12 : 0;
      const radioTop = radio.getBoundingClientRect().top - p.top;
      setRoom({ top: Math.round(Math.max(belowBanner, belowBall)), bottom: Math.round(p.height - radioTop + 16) });
    };
    measure();
    window.addEventListener('resize', measure);
    // another theme can have a taller banner or radio
    const themes = new MutationObserver(measure);
    themes.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    return () => {
      window.removeEventListener('resize', measure);
      themes.disconnect();
    };
  }, [phone, isLoaded, portal]);

  // the tapes not in the radio, lying in a pile with their spines out
  const pile = (tracks || []).filter((t) => !activeTrack || t.id !== activeTrack.id);
  // until Icecast answers, blank tapes stand in for them
  const [blanks] = useState(lastCount);
  useEffect(() => {
    if (!Array.isArray(tracks) || tracks.length === 0) return;
    try {
      localStorage.setItem(COUNT_KEY, String(tracks.length));
    } catch {
      // private browsing: the count just isn't remembered
    }
  }, [tracks && tracks.length]);

  // The portal and the jukebox load a tape without ejecting the last one first. A swap stops the
  // stream (see useStream), so if the radio was on, press play again once the new tape is in.
  const playOn = useRef(false);
  const loadTape = useCallback((track) => {
    playOn.current = spinTheBall && loaded?.id !== track.id;
    setLoaded(track);
  }, [spinTheBall, loaded?.id]);
  useEffect(() => {
    if (playOn.current) controls.current?.play();
    playOn.current = false;
  }, [loaded?.id]);

  // the jukebox's own tape, if it's on the air
  const jukebox = tracks?.find((t) => t.id === MOUNT);
  const jukeboxIn = loaded?.id === MOUNT;
  // Listen, inside the jukebox: its tape goes in the radio, whatever was in there, and plays
  const listen = () => {
    if (jukeboxIn) { if (spinTheBall) controls.current?.pause(); else controls.current?.play(); return; }
    playOn.current = true;
    setLoaded(jukebox);
  };

  const DiscoBall = activeTrack === null ?  null :  <Disco spinTheBall={spinTheBall} />;
  // loaded, but no streams are live
  const nothingOnAir = Array.isArray(tracks) && tracks.length === 0;

  return (
    <Container className="sbc-player">
      <div className="drag-area" ref={constraintsRef}>
        <Bottom className="sbc-machines" $activeTrack={activeTrack}>
          {wideScreen && <TV channels={channels} radioOn={spinTheBall} />}
          <Radio tracks={tracks} activeTrack={activeTrack} nothingOnAir={nothingOnAir} offAir={offAir} setActiveTrack={setLoaded} onPlayingChange={setSpinTheBall} controls={controls} onState={setRadio} />
          {portal && crayons}
        </Bottom>
        <Top className="sbc-tapes" $room={room} $dim={isLoaded}>
          {portal ? (
            <Portal tracks={tracks} blanks={blanks} activeTrack={activeTrack} offAir={offAir} radio={radio} controls={controls} loadTape={loadTape} constraintsRef={constraintsRef} crate={crate} openCrate={openCrate} />
          ) : (
          <div className="sbc-pile">
            {/* no tapes on air: the sunset where the pile would be (12/10) */}
            {nothingOnAir && <TapeSunset />}
            {tracks === null && Array.from({ length: blanks }, (_, i) => <BlankTape key={`blank${i}`} index={i} />)}
            {pile.map((track, i) => (
              <PileTape key={track.id} index={i} track={track} constraintsRef={constraintsRef} activeTrack={activeTrack} setActiveTrack={setLoaded} />
            ))}
          </div>
          )}
        </Top>
      </div>
      <Background className="sbc-dim" $activeTrack={activeTrack} $spinTheBall={spinTheBall}/>
      {DiscoBall}
      {crate && <Crate theme={theme} playing={jukeboxIn && spinTheBall} canPlay={!!jukebox || jukeboxIn} onPlay={listen} onClose={closeCrate} />}
    </Container>
  )
};

const Container = styled.div`
  position: absolute;
  width: 100vw;
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
`
const Background = styled.div`
  position: absolute;
  width: 100%;
  height: 100%;
  background-color: ${props => props.$activeTrack !== null  && 'rgb(0, 0, 0, .5)'};
  animation: ${props => props.$spinTheBall === true  && 'reflect 4s forwards infinite'};
`

const Bottom = styled.div`
  position: absolute;
  display: flex;
  justify-content: flex-end;
  position: absolute;
  bottom: 0;
  left: 0;
  width: 98%;
  z-index: ${props => props.$activeTrack && '100'};
  margin-bottom: 1.5rem;
`

const Top = styled.div`
  position: absolute;
  z-index: 10;
  padding-top: 5rem;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  top: 0;
  left: 0;
  width: 100%;
  transition: filter .4s ease;

  /* the pile dims with the page while a tape is in the radio (the sbc-dim layer is behind it) */
  ${(p) => p.$dim && 'filter: brightness(.5);'}

  /* phones: the pile sits in the middle of the space it has (see the room effect above) */
  ${(p) => p.$room && `
    top: ${p.$room.top}px;
    bottom: ${p.$room.bottom}px;
    padding-top: 0;
    justify-content: safe center;
    transition: top .9s ease, bottom .9s ease, filter .4s ease;
  `}
  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

export default Player;
