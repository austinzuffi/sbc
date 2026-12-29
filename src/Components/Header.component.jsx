import React from 'react';
import styled from 'styled-components';
import { MdMoreHoriz } from 'react-icons/md'
import { BlockLetter } from '../blockArt';
import skull from '../Images/pirate/skull.svg';

const WORDS = ['SOFT', 'BOYS', 'CLUB'];
const COUNT = WORDS.join('').length;

const Header = ({ theme }) => {
  // the ANSI theme draws the letters in pixel blocks, like backstage
  const ansi = theme === 'ansi';
  // the pirate theme puts one of the flag's skulls between the words
  const pirate = theme === 'pirate';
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

export default Header;
