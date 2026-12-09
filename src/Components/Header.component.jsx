import React from 'react';
import styled, { keyframes } from 'styled-components';
import { MdMoreHoriz } from 'react-icons/md'
import { BlockLetter } from '../blockArt';

// pictures of the top of the archive (pioneer.softboys.club), one for each of its themes:
// 760x215 screenshots at 2x
import portalGreen from '../Images/portal-green.png';
import portalWalnut from '../Images/portal-walnut.png';
import portalShore from '../Images/portal-shore.png';
import portalJelly from '../Images/portal-jelly.png';
import portalAnsi from '../Images/portal-ansi.png';

// the archive has no classic theme of its own; classic shows it in its usual green
const PORTALS = { walnut: portalWalnut, shore: portalShore, jelly: portalJelly, ansi: portalAnsi };

const WORDS = ['SOFT', 'BOYS', 'CLUB'];
const COUNT = WORDS.join('').length;

const Header = ({ theme }) => {
  // the ANSI theme draws the letters in pixel blocks, like backstage
  const ansi = theme === 'ansi';
  let n = 0;
  return (
    <Banner className="sbc-banner">
      {WORDS.map((word, w) => (
        <React.Fragment key={word}>
          {w > 0 && <MdMoreHoriz className="sbc-banner-dots" color="white" size=".2em" />}
          {[...word].map((c) => {
            const i = n++;
            return (
              <Letter className="sbc-letter" key={i}>
                {ansi ? <BlockLetter char={c} index={i} count={COUNT} /> : c}
              </Letter>
            );
          })}
        </React.Fragment>
      ))}
      {/* the way backstage goes through the door (/join/): sign up or log in, then pioneer */}
      <RadioBox className="sbc-badge sbc-portal" href="/join/" aria-label="Backstage: the Soft Boys Club archive" title="backstage: the archive">
        <Portal className="sbc-portal-picture" src={PORTALS[theme] || portalGreen} alt="" />
      </RadioBox>
    </Banner>
  )
};


const Banner = styled.div`
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-evenly;
  background-color: var(--banner);
  padding-left: .5rem;
`;

const Letter = styled.div`
  font-family: 'Arima Madurai', cursive;
  color: var(--banner-ink);
  font-size: 1.7rem;
  font-weight: 800;
`;

// while a station plays, the page pulses darker and lighter (the reflect animation on the
// sbc-dim layer in Player); the window follows the same 4 s beat
const reflect = keyframes`
  0%, 100% { filter: brightness(.5); }
  50% { filter: brightness(.8); }
`;

// A small tilted window onto the archive. It straightens and grows under the pointer.
// It sits above the page's dim layer, so it dims itself along with the page while a tape
// is in the radio (good for a screen left on a station), and lights back up under the pointer.
const RadioBox = styled.a`
  overflow: hidden;
  transform-origin: top right;
  transition: transform .2s, filter .4s ease;
  .sbc-app:has(.sbc-radio[data-loaded="yes"]) & {
    filter: brightness(.5);
  }
  .sbc-app:has(.sbc-radio[data-phase="playing"]) & {
    animation: ${reflect} 4s infinite;
  }
  @media (prefers-reduced-motion: reduce) {
    animation: none !important;
  }
  @media (hover: hover) {
    &:hover {
      transform: rotate(0deg) scale(1.6);
      z-index: 12;
    }
    /* as specific as the dimming rules above, so it wins over them */
    .sbc-app:has(.sbc-radio) &:hover {
      filter: none;
      animation: none;
    }
  }
@media only screen and (orientation: portrait) {
    transform: rotate(-5deg);
    width: 34%;
    height: 3.4rem;
    background-color: var(--badge);
    display: flex;
    align-items: center;
    justify-content: center;
    border: .1rem solid var(--badge-ink);
    border-radius: .5rem;
    position: absolute;
    right: 0;
    top: 2rem;
    z-index: 11;
  }
  @media (min-width: 800px) {
    border-radius: .5rem;
    transform: rotate(-4deg);
    width: 22%;
    height: 4.8rem;
    background-color: var(--badge);
    display: flex;
    align-items: center;
    justify-content: center;
    border: .3rem solid var(--badge-ink);
    position: absolute;
    right: 0;
    top: 2rem;
    z-index: 11;
  }
`;

// the top left corner of the picture is the part that has to show
const Portal = styled.img`
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: left top;
`;

export default Header;
