import React, { useCallback, useEffect, useRef, useState } from 'react';

// components
import Radio from '../Radio/Radio.component';
import PileTape, { BlankTape } from '../Cassette/PileTape.component';
import Disco from '../Disco/Disco.component';
import TV from '../TV/TV.component';
import TapeSunset from '../TapeSunset.component';
import Portal from '../Portal/Portal.component';
import Crate from '../Jukebox/Crate.component';
import WallBox, { PEEK } from '../Jukebox/WallBox.component';
import useJukebox from '../Jukebox/useJukebox';
import usePicks from '../Jukebox/usePicks';
import useCrate from '../Jukebox/useCrate';

import { MOUNT } from '../../jukebox';
import useMedia from '../../useMedia';
import useSlide from './useSlide';

// libraries
import styled from 'styled-components';
import './Player.css';

// the TV only fits beside the radio on a wide, landscape screen
const WIDE = '(min-width: 1000px) and (orientation: landscape)';
// same phone rule as the rest of the site
const PHONE = '(max-width: 799px), (orientation: portrait)';
// a phone on its side, or a very short window
const SHORT = '(max-height: 560px)';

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
  const phone = useMedia(PHONE), short = useMedia(SHORT);
  // phones have the tapes and the jukebox side by side, and a swipe between them
  const pop = !portal && (phone || short);
  const constraintsRef = useRef(null);
  // the tape as it was when it was loaded
  const [loaded, setLoaded] = useState(null);
  const [spinTheBall, setSpinTheBall] = useState(false);
  // what the portal's own buttons need: the radio's state, and its functions
  const [radio, setRadio] = useState({ phase: 'idle', skippable: false, waiting: false, volume: 1 });
  const controls = useRef(null);
  // on phones, the space the tape pile gets: { top, bottom } in px inside the player
  const [room, setRoom] = useState(null);

  // The loaded tape's latest details (song title) from the station list. If its station has
  // gone off air it stays in the radio, which keeps trying to tune back in.
  const live = loaded && tracks ? tracks.find((t) => t.id === loaded.id) : null;
  const activeTrack = loaded ? (live || loaded) : null;
  const offAir = !!loaded && Array.isArray(tracks) && !live;
  const isLoaded = activeTrack !== null;

  // the tapes on a phone: in the middle of the space above the radio, or beside it
  useEffect(() => {
    if (!pop) { setRoom(null); return undefined; }
    const measure = () => {
      const player = constraintsRef.current;
      const radio = document.getElementById('radio-body');
      if (!player || !radio) return;
      const p = player.getBoundingClientRect(), r = radio.getBoundingClientRect();
      const banner = document.querySelector('.sbc-banner');
      const top = Math.max(0, banner ? banner.getBoundingClientRect().bottom - p.top : 0) + 12;
      if (phone && !short) setRoom({ top, bottom: Math.round(p.bottom - r.top + 12), right: PEEK });
      else setRoom({ top: 12, bottom: 30, right: Math.round(p.right - r.left) + PEEK });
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
  }, [pop, phone, short]);
  const player = useRef(null);
  const { side, go, swiped } = useSlide(pop, player);
  // Play with no tape in: the next one that goes in plays
  const playNext = useRef(false);
  const showTapes = useCallback((play) => { playNext.current = play; go('tapes'); }, [go]);
  const showSide = useCallback((to) => { playNext.current = false; go(to); }, [go]);
  // whoever was inside the jukebox comes back to the jukebox
  useEffect(() => { if (crate && pop) go('jukebox'); }, [crate, pop, go]);

  // the tapes not in the radio, lying in a pile with their spines out
  const pile = (tracks || []).filter((t) => t.id !== MOUNT && (!activeTrack || t.id !== activeTrack.id));
  // until Icecast answers, blank tapes stand in for them
  const [blanks] = useState(lastCount);
  useEffect(() => {
    if (!Array.isArray(tracks) || tracks.length === 0) return;
    try {
      localStorage.setItem(COUNT_KEY, String(tracks.filter((t) => t.id !== MOUNT).length));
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
  // On the front page it's a machine of its own: the tape player has no tape in then, and a tape can go
  // in at any time, which turns the jukebox off. (The portal still has it as a tape.)
  const jukeboxOn = jukeboxIn && !portal;
  const tapeIn = jukeboxOn ? null : activeTrack;
  const { state, askSoon } = useJukebox(!portal || crate, crate ? 5000 : 8000);
  const picks = usePicks(state, askSoon);
  const [crateWanted, setCrateWanted] = useState(false);
  const wantCrate = useCallback(() => setCrateWanted(true), []);
  const { crate: records, failed, load } = useCrate(crateWanted || crate);
  // its power button
  const power = () => {
    if (jukeboxIn && spinTheBall) { controls.current?.pause(); setLoaded(null); } else listen();
  };
  const loadFromPile = useCallback((track) => {
    playOn.current = playNext.current || spinTheBall;
    playNext.current = false;
    setLoaded(track);
  }, [spinTheBall]);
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
    <Container ref={player} className="sbc-player" $swipe={pop}>
      <div className="drag-area" ref={constraintsRef}>
        <Bottom className="sbc-machines" $activeTrack={activeTrack}>
          {wideScreen && <TV channels={channels} radioOn={spinTheBall} jukebox={{ state, crate: records, wantCrate, picks, theme }} />}
          <Radio tracks={tracks} activeTrack={activeTrack} jukeboxOn={jukeboxOn} onTapes={pop && !nothingOnAir ? showTapes : null} nothingOnAir={nothingOnAir} offAir={offAir} setActiveTrack={setLoaded} onPlayingChange={setSpinTheBall} controls={controls} onState={setRadio} />
          {portal && crayons}
        </Bottom>
        <Top className="sbc-tapes" $room={room} $dim={!!tapeIn} inert={pop && side !== 'tapes'}>
          {portal ? (
            <Portal tracks={tracks} blanks={blanks} activeTrack={activeTrack} offAir={offAir} radio={radio} controls={controls} loadTape={loadTape} constraintsRef={constraintsRef} crate={crate} openCrate={openCrate} />
          ) : (
          <div className="sbc-pile">
            {/* no tapes on air: the sunset where the pile would be (12/10) */}
            {nothingOnAir && <TapeSunset />}
            {tracks === null && Array.from({ length: blanks }, (_, i) => <BlankTape key={`blank${i}`} index={i} />)}
            {pile.map((track, i) => (
              <PileTape key={track.id} index={i} track={track} constraintsRef={constraintsRef} activeTrack={tapeIn} setActiveTrack={loadFromPile} swiped={pop ? swiped : null} />
            ))}
          </div>
          )}
        </Top>
      </div>
      <Background className="sbc-dim" $activeTrack={activeTrack} $spinTheBall={spinTheBall}/>
      {DiscoBall}
      {!portal && (
        <WallBox
          theme={theme} state={state} crate={records} wantCrate={wantCrate} picks={picks} pop={pop} side={side} onSide={showSide}
          on={jukeboxIn && spinTheBall} canPlay={!!jukebox || jukeboxIn} onPower={power} onOpen={openCrate}
          onKeep={(title) => controls.current?.keep(title, 'jukebox', jukebox?.station)}
          volume={radio.volume} onVolume={(v) => controls.current?.turnKnob(v)}
        />
      )}
      {crate && <Crate theme={theme} state={state} crate={records} failed={failed} load={load} picks={picks} playing={jukeboxIn && spinTheBall} canPlay={!!jukebox || jukeboxIn} onPlay={listen} onClose={closeCrate} />}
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
  /* sideways is ours (useSlide) */
  ${(p) => p.$swipe && 'touch-action: pan-y;'}
`
const Background = styled.div`
  position: absolute;
  /* only light: with no tape in it lies over the player, whose buttons have to work */
  pointer-events: none;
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
  z-index: ${(p) => p.$activeTrack && '100'};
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

  /* phones: the pile, and the jukebox beside it (see the room effect above, and useSlide) */
  ${(p) => p.$room && `
    z-index: 40;
    top: ${p.$room.top}px;
    bottom: ${p.$room.bottom}px;
    width: calc(100% - ${p.$room.right}px);
    padding-top: 0;
    justify-content: safe center;
    pointer-events: none;
    translate: calc(var(--at, 0) * -115vw) 0;
    .sbc-pile { pointer-events: auto; }
  `}
  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

export default Player;
