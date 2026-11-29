import React, { useLayoutEffect, useRef } from 'react';
import styled from 'styled-components';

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

// Writing that grows to fill its box: the biggest size (up to 2rem) at which it still fits.
const FitText = ({ text, Box, className }) => {
  const box = useRef(null);
  const inner = useRef(null);
  useLayoutEffect(() => {
    const el = box.current;
    const span = inner.current;
    if (!el || !span) return undefined;
    const fit = () => {
      const cs = getComputedStyle(el);
      const w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const h = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      let lo = 0.5 * rem;
      let hi = 2 * rem;
      while (hi - lo > 0.5) {
        const mid = (lo + hi) / 2;
        span.style.fontSize = `${mid}px`;
        if (span.scrollWidth <= w && span.offsetHeight <= h) lo = mid;
        else hi = mid;
      }
      span.style.fontSize = `${lo}px`;
    };
    fit();
    // again once the handwriting font has arrived, and when the page is resized
    if (document.fonts) document.fonts.ready.then(fit);
    const ro = window.ResizeObserver ? new ResizeObserver(fit) : null;
    if (ro) ro.observe(el);
    return () => { if (ro) ro.disconnect(); };
  }, [text]);
  return (
    <Box ref={box} className={className}>
      <FitInner ref={inner}>{text}</FitInner>
    </Box>
  );
};

// The tape as it sits in the radio: only its top edge sticks out of the deck. Its label is
// written on by hand, as big as it fits.
const Cassette = ({ track }) => (
  <CassetteClosed className="sbc-tape sbc-tape-loaded">
    <FitText Box={LoadedTitle} className="sbc-tape-label sbc-tape-label-loaded" text={edgeLabel(track)} />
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

const LoadedTitle = styled(Title)`
  font-family: 'Permanent Marker', 'Caveat', cursive;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
`;

const FitInner = styled.span`
  display: block;
  max-width: 100%;
  line-height: 1.05;
  overflow-wrap: normal;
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

