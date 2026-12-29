import React from 'react';
import styled from 'styled-components';
import { MdMoreHoriz } from 'react-icons/md'
import { BlockLetter } from '../blockArt';
import { dimWithPage } from '../dimWithPage';
import { frontOf } from '../jukebox';
import Art from './Jukebox/Art.component';
import skull from '../Images/pirate/skull.svg';

const WORDS = ['SOFT', 'BOYS', 'CLUB'];
const COUNT = WORDS.join('').length;

const Header = ({ theme, openCrate }) => {
  // the ANSI theme draws the letters in pixel blocks, like backstage
  const ansi = theme === 'ansi';
  // the pirate theme puts one of the flag's skulls between the words
  const pirate = theme === 'pirate';
  const { front, door } = frontOf(theme);
  let n = 0;
  return (
    <Banner className="sbc-banner">
      {WORDS.map((word, w) => (
        <React.Fragment key={word}>
          {w > 0 && (pirate
            ? <img className="sbc-banner-skull" src={skull} alt="" />
            : <MdMoreHoriz className="sbc-banner-dots" color="white" size=".2em" />)}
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
      <Door className="sbc-badge sbc-door" data-front={front} type="button" title="Pick a song, everyone hears it" onClick={openCrate}>
        <Art front={front} />
        <b>{door}</b>
      </Door>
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

// The way into the jukebox (src/Components/Jukebox), tilted. It straightens and grows under the
// pointer. What it looks like in each theme is in themes/jukebox.css.
// It fades with the page while a tape is in (dimWithPage).
const Door = styled.button`
  overflow: hidden;
  padding: 0;
  cursor: pointer;
  transform-origin: top right;
  ${dimWithPage}
  transition: transform .2s, filter .4s ease;
  @media (hover: hover) {
    &:hover {
      transform: rotate(0deg) scale(1.2);
      z-index: 12;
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

export default Header;
