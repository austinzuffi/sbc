import React, { lazy, Suspense, useCallback, useState } from 'react';
import styled from 'styled-components';
import EtchLabel from './EtchLabel.component';
import EtchEq from './EtchEq.component';
import { useDoubleTap } from './useDoubleTap';
import { canHearRadio } from '../../radioAudio';
import { useAnsi } from '../../useAnsi';

// the full-screen visualizer (an Easter egg), downloaded only when someone finds it
const FullVisualizer = lazy(() => import('./FullVisualizer.component'));

// What's written on the label of a loaded tape: the station's description, trimmed for a label:
// a title before a colon is dropped ("Diamonds in the Ruff: rare '90s jungle ..." keeps what
// follows), and so is a year in brackets at the end ("... Tracks [2006]"). Without a
// description it's the genre. Icecast fills a missing description with "Unspecified
// description", which doesn't count.
const edgeLabel = (track) => {
  const genre = (track.genre || '').trim();
  let desc = (track.desc || '').trim();
  if (/^unspecified description$/i.test(desc)) desc = '';
  desc = desc
    .replace(/^[^:]*:\s+(?=\S)/, '')
    .replace(/\s*[[(]\s*\d{4}\s*[\])]\s*$/, '')
    .trim();
  return desc || genre || 'Just Chill';
};

// The tape as it sits in the radio: only its top edge sticks out of the deck. The tape is an
// Etch A Sketch: its own edge is the frame (red in the classic theme), its inside the grey
// screen, and the label's words are drawn on it (EtchLabel), with an equalizer underneath
// that moves with the sound (EtchEq; eq is its mode; not on ansi, whose radio screen has its
// own graph). Double-tap the screen and MilkDrop
// fills the whole screen (FullVisualizer), where the page can listen without risking playback.
const Cassette = ({ track, eq = 'off' }) => {
  const [full, setFull] = useState(false);
  const closeFull = useCallback(() => setFull(false), []);
  // the ansi radio's LCD draws the sound already, so the tape leaves its equalizer out
  const ansi = useAnsi();
  const onTap = useDoubleTap(() => { if (canHearRadio()) setFull(true); });
  return (
  <CassetteClosed className="sbc-tape sbc-tape-loaded" style={{ position: 'relative' }}>
    <ShellScreen className="sbc-etch-screen" onPointerUp={onTap}>
      <LabelArea>
        <EtchLabel text={edgeLabel(track)} vb={[270, 46]} color="#45494C" />
      </LabelArea>
      {!ansi && (
        <EqArea>
          <EtchEq mode={eq} />
        </EqArea>
      )}
    </ShellScreen>
    {full && <Suspense fallback={null}><FullVisualizer onClose={closeFull} /></Suspense>}
  </CassetteClosed>
  );
};

const LabelArea = styled.div`
  flex: 1 1 auto;
  min-height: 0;
`;

// a thin strip along the bottom of the screen
const EqArea = styled.div`
  flex: 0 0 28%;
  --etch-ink: #45494C;
`;

// the grey aluminium-powder screen, filling the tape inside its edge
const ShellScreen = styled.div`
  position: absolute;
  inset: 0 0 .5rem;
  padding: .3rem .4rem .2rem;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  border-radius: .25rem .25rem 0 0;
  background:
    linear-gradient(115deg, rgb(255 255 255 / 0) 30%, rgb(255 255 255 / .35) 45%, rgb(255 255 255 / 0) 60%),
    linear-gradient(#DCDEDB, #C4C7C4);
  box-shadow: inset 0 .1rem .25rem rgb(0 0 0 / .4);
  /* a double-tap opens the visualizer, not the zoom */
  touch-action: manipulation;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
`;

// The front of the tape, with its label and reels. In the pile it is the top of the tape's
// box (PileTape), so you see it when a tape is pulled out and turned to face you.
export const CassetteFace = ({ track, name }) => (
  <CassetteOpen className="sbc-tape">
    <Title className="sbc-tape-label">{name}</ Title>
    <Holes className="sbc-tape-holes">
      <Hole className="sbc-tape-hole"></Hole >
      <Hole className="sbc-tape-hole"></Hole >
    </Holes>
    <CassetteBottom className="sbc-tape-genre">{track.genre}</CassetteBottom>
  </CassetteOpen>
);

const Title = styled.div`
  text-align: center;
  font-family: 'Rock Salt', cursive;
  font-size: .6rem;
  color: var(--tape-ink);
  width: 90%;
  height: 3rem;
  border: solid .1rem var(--tape-ink);
  border-radius: .3rem;
  padding: .3rem;
  background: var(--tape-label);
`;

// const THEME_TITLE = styled(Title)`
//   background: #F3F6F9;
//   border: solid .1rem #F3F6F9;
//   color: #FFE186;
// `

const CassetteOpen = styled.div`
  position: relative;
  z-index: 6;
  padding-top: .25rem;
  padding-bottom: .25rem;
  width: 15rem;
  height: auto;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  align-content: center;
  cursor: pointer;
  border: double .3rem var(--tape-edge);
  border-radius: .5rem;
  overflow: hidden;
  background: var(--tape);
`;

// const THEME_CASSETTE_OPEN = styled(CassetteOpen)`
//   background: white;
//   border: double .3rem #F3F6F9;
// `

const CassetteClosed = styled.div`
  padding-top: .25rem;
  padding-bottom: .25rem;
  width: 15rem;
  height: 4rem;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  align-items: center;
  align-content: center;
  /* nothing to click on a tape in the radio (eject is the button) */
  cursor: default;
  border-top: double .3rem var(--tape-edge);
  border-left: double .3rem var(--tape-edge);
  border-right: double .3rem var(--tape-edge);
  border-radius: .5rem;
  overflow: hidden;
  background: var(--tape);
`;

// const THEME_CASSETTE_CLOSED = styled(CassetteClosed)`
//   background: white;
//   border: double .3rem #F3F6F9;
// `

const CassetteBottom = styled.div`
  font-family: 'Rock Salt', cursive;
  font-size: .5rem;
  display: flex;
  justify-content: center;
  width: 12rem;
  border: solid .1rem var(--tape-ink);
  border-radius: .3rem;
  height: 1.3rem;
  background: var(--tape-label);
`;

// const THEME_CASSETTE_BOTTOM = styled(CassetteBottom)`
//   background: #F3F6F9;
//   border: solid .1rem #F3F6F9;
//   color: #FFE186;
// `

const Holes = styled.div`
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  width: 10rem;
  padding: 1rem;
  height: auto;
`;

const Hole = styled.div`
  width: 2rem;
  height: 2rem;
  background: var(--tape-hole);
  border-radius: 50%;
  border: dashed .3rem var(--tape-reel);
`;

// const THEME_HOLE = styled(Hole)`
//   border: dashed .3rem transparent;
// `

export default Cassette;

