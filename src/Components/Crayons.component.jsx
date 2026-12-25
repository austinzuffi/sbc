import React from 'react';
import styled from 'styled-components';
import { dimWithPage } from '../dimWithPage';
import skull from '../Images/pirate/skull.svg';
import drop from '../Images/oil/drop.svg';
import peak from '../Images/contour/mark.svg';

// One crayon per color theme, under the RADIO badge. Clicking one colors the page with it.
// Only on desktop; phones get the theme button in the footer. They fade with the page while
// a tape is in (dimWithPage).
const CRAYONS = {
  classic: { color: '#E9573F', tilt: -7 },
  walnut: { color: '#987044', tilt: 3 },
  shore: { color: '#647D7D', tilt: 9 },
  jelly: { color: '#D3DBDF', tilt: -4 },
  // the backstage sunset, top to bottom
  ansi: { color: 'linear-gradient(#ffd36e, #ff8fc8 30%, #ff3fa4 55%, #b9a8ff 82%, #8fe0ff)', tilt: 6 },
  // the flag's red, with one of its skulls on the wrapper
  pirate: { color: '#B46F68', tilt: -3, mark: skull },
  // pink, amber, mint and violet oil, with a drop of it on the wrapper
  oil: { color: 'linear-gradient(#FF6BA8, #FFB84D 35%, #74F0B6 65%, #AE93FF)', tilt: -5, mark: drop },
  // navy with the four inks drawn down it, and a small peak on the wrapper
  contour: { color: 'linear-gradient(90deg, #AE93FF 0 14%, #23305A 14% 24%, #74F0B6 24% 36%, #23305A 36% 64%, #FFB84D 64% 76%, #23305A 76% 86%, #FF6BA8 86%)', tilt: 7, mark: peak }
};

const Crayons = ({ themes, theme, setTheme }) => (
  <Box className="sbc-crayons">
    {themes.map((name) => (
      <Crayon
        className="sbc-crayon"
        key={name}
        type="button"
        title={`${name} colors`}
        aria-label={`Use the ${name} colors`}
        aria-pressed={theme === name}
        $tilt={CRAYONS[name].tilt}
        $picked={theme === name}
        onClick={() => setTheme(name)}
      >
        <Tip $color={CRAYONS[name].color} />
        <Stick $color={CRAYONS[name].color}>
          {CRAYONS[name].mark && <Mark src={CRAYONS[name].mark} alt="" />}
        </Stick>
      </Crayon>
    ))}
  </Box>
);

const Box = styled.div`
  position: absolute;
  top: 8.6rem;
  right: 5%;
  z-index: 11;
  display: flex;
  /* closer together below about 850px, where the row would reach the tape pile */
  gap: min(.7rem, (45vw - 20.9rem) / 7);
  ${dimWithPage}

  @media (max-width: 799px), (orientation: portrait) {
    display: none;
  }
`;

// the picked crayon is pulled out of the row
const Crayon = styled.button`
  width: 1.3rem;
  height: 5.5rem;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  transform: rotate(${(props) => props.$tilt}deg) translateY(${(props) => (props.$picked ? '-.7rem' : '0')});
  transition: transform .15s;

  &:hover {
    transform: rotate(${(props) => props.$tilt}deg) translateY(-.7rem);
  }
`;

const Tip = styled.div`
  width: 100%;
  height: 1.2rem;
  background: ${(props) => props.$color};
  clip-path: polygon(50% 0, 82% 100%, 18% 100%);
`;

// a paper wrapper with a dark band at each end
const Stick = styled.div`
  flex: 1;
  display: grid;
  place-items: center;
  width: 100%;
  border-radius: .15rem;
  outline: .05rem solid rgb(0, 0, 0, .35);
  background:
    linear-gradient(
      transparent 0 10%,
      rgb(0, 0, 0, .35) 10% 15%,
      rgb(255, 255, 255, .28) 15% 85%,
      rgb(0, 0, 0, .35) 85% 90%,
      transparent 90%
    ),
    ${(props) => props.$color};
`;

// a picture printed on the wrapper
const Mark = styled.img`
  width: 70%;
`;

export default Crayons;
