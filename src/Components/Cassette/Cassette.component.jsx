import React from 'react';
import styled from 'styled-components';

// The tape as it sits in the radio: only its top edge sticks out of the deck.
const Cassette = ({ track }) => (
  <CassetteClosed className="sbc-tape sbc-tape-loaded">
    <Title className="sbc-tape-label">{track.genre || 'Just Chill'}</ Title>
  </CassetteClosed>
);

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
  cursor: pointer;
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

