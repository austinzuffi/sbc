import React, { useCallback, useEffect, useRef, useState } from 'react';

// components
import Radio from '../Radio/Radio.component';
import PileTape, { BlankTape } from '../Cassette/PileTape.component';
import Disco from '../Disco/Disco.component';
import TV from '../TV/TV.component';
import TapeSunset from '../TapeSunset.component';
import Portal from '../Portal/Portal.component';
import Crate from '../Jukebox/Crate.component';
import WallBox from '../Jukebox/WallBox.component';
import Shelf from '../Shelf/Shelf.component';
import useJukebox from '../Jukebox/useJukebox';
import usePicks from '../Jukebox/usePicks';
import useCrate from '../Jukebox/useCrate';

import { MOUNT } from '../../jukebox';
import useMedia from '../../useMedia';
import { useMember } from '../../member';
import useSlide from './useSlide';

// libraries
import styled from 'styled-components';
import './Player.css';

// the TV only fits beside the radio on a wide, landscape screen
const WIDE = '(min-width: 1000px) and (orientation: landscape)';
// too narrow for both halves of the shelf (the same rule as in shelf.css)
const SMALL = '(max-width: 1099px), (orientation: portrait)';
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
  const phone = useMedia(SMALL), short = useMedia(SHORT);
  // phones have room for the tapes or the jukebox, and a swipe between them
  const pop = !portal && (phone || short);
  const constraintsRef = useRef(null);
  // the tape as it was when it was loaded
  const [loaded, setLoaded] = useState(null);
  const [spinTheBall, setSpinTheBall] = useState(false);
  // what the portal's own buttons need: the radio's state, and its functions
  const [radio, setRadio] = useState({ phase: 'idle', skippable: false, waiting: false, volume: 1 });
  const controls = useRef(null);
  // The loaded tape's latest details (song title) from the station list. If its station has
  // gone off air it stays in the radio, which keeps trying to tune back in.
  const live = loaded && tracks ? tracks.find((t) => t.id === loaded.id) : null;
  const activeTrack = loaded ? (live || loaded) : null;
  const offAir = !!loaded && Array.isArray(tracks) && !live;
  const isLoaded = activeTrack !== null;

  const player = useRef(null);
  const { side, go, swiped } = useSlide(pop, player);
  const showTapes = useCallback(() => go('tapes'), [go]);
  const { user } = useMember();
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
  const { state, askSoon } = useJukebox(!portal || crate, crate ? 5000 : 8000);
  const picks = usePicks(state, askSoon);
  const [crateWanted, setCrateWanted] = useState(false);
  const wantCrate = useCallback(() => setCrateWanted(true), []);
  const { crate: records, failed, load } = useCrate(crateWanted || crate);
  // whatever is picked goes in the player and plays, whatever was in there
  const loadFromPile = useCallback((track) => {
    playOn.current = true;
    setLoaded(track);
  }, []);
  // Everyone hears a pick on the jukebox: so does whoever picked it. Nobody's tape stops for a pick
  // that has to join first.
  const pickAndHear = {
    ...picks,
    press: (song) => {
      if (user && jukebox && !jukeboxIn && !picks.where(song.code).mine) loadFromPile(jukebox);
      picks.press(song);
    },
  };
  // Listen, inside the jukebox: its tape goes in the radio, whatever was in there, and plays
  const listen = () => {
    if (jukeboxIn) { if (spinTheBall) controls.current?.pause(); else controls.current?.play(); return; }
    playOn.current = true;
    setLoaded(jukebox);
  };

  // Play with nothing in: the jukebox, if that's what is in front of them; otherwise the tapes
  const playEmpty = () => {
    if (side !== 'jukebox' || !jukebox) { showTapes(); return false; }
    listen();
    return true;
  };

  const DiscoBall = activeTrack === null ?  null :  <Disco spinTheBall={spinTheBall} />;
  // loaded, but no streams are live
  const nothingOnAir = Array.isArray(tracks) && tracks.length === 0;

  return (
    <Container ref={player} className="sbc-player" $swipe={pop}>
      <div className="drag-area" ref={constraintsRef}>
        <Bottom className="sbc-machines" $activeTrack={activeTrack}>
          {wideScreen && <TV channels={channels} radioOn={spinTheBall} jukebox={{ state, crate: records, wantCrate, picks: pickAndHear, theme }} />}
          <Radio tracks={tracks} activeTrack={activeTrack} jukebox={jukeboxIn && !portal ? { by: state?.now?.by } : null} onTapes={pop && !nothingOnAir ? showTapes : null} onPlayEmpty={pop && !nothingOnAir ? playEmpty : null} nothingOnAir={nothingOnAir} offAir={offAir} setActiveTrack={setLoaded} onPlayingChange={setSpinTheBall} controls={controls} onState={setRadio} />
          {portal && crayons}
        </Bottom>
        <Top className="sbc-tapes">
          {portal ? (
            <Portal tracks={tracks} blanks={blanks} activeTrack={activeTrack} offAir={offAir} radio={radio} controls={controls} loadTape={loadTape} constraintsRef={constraintsRef} crate={crate} openCrate={openCrate} />
          ) : (
          <Shelf phone={pop} side={side} go={go} theme={theme} count={(tracks ? tracks.filter((t) => t.id !== MOUNT).length : blanks)} tapes={(
          <div className="sbc-pile">
            {/* no tapes on air: the sunset where the pile would be (12/10) */}
            {nothingOnAir && <TapeSunset />}
            {tracks === null && Array.from({ length: blanks }, (_, i) => <BlankTape key={`blank${i}`} index={i} />)}
            {pile.map((track, i) => (
              <PileTape key={track.id} index={i} track={track} constraintsRef={constraintsRef} activeTrack={null} setActiveTrack={loadFromPile} swiped={pop ? swiped : null} />
            ))}
          </div>
          )} jukebox={(
            <WallBox
              theme={theme} state={state} crate={records} wantCrate={wantCrate} picks={pickAndHear} pop={pop}
              on={jukeboxIn && spinTheBall} canPlay={!!jukebox || jukeboxIn} onListen={listen} onOpen={openCrate}
              onKeep={(title) => controls.current?.keep(title, 'jukebox', jukebox?.station)}
            />
          )} />
          )}
        </Top>
      </div>
      <Background className="sbc-dim" $activeTrack={activeTrack} $spinTheBall={spinTheBall}/>
      {DiscoBall}
      {crate && <Crate theme={theme} state={state} crate={records} failed={failed} load={load} picks={pickAndHear} playing={jukeboxIn && spinTheBall} canPlay={!!jukebox || jukeboxIn} onPlay={listen} onClose={closeCrate} />}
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
`

export default Player;
