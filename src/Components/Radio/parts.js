import styled from 'styled-components';

// The radio's own parts. Colors come from the theme (index.css); themes/*.css restyles them by
// their sbc- class names.

export const Body = styled.div`
  order: 2;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  background: var(--radio);
  border-radius: 3.5rem 1rem 3.5rem 1rem;
  border: outset .3rem var(--radio-edge);
  width: 21rem;
  align-self: flex-end;
  /* room for the volume knob on the right edge */
  margin-right: 1.5rem;
`;

export const Buttons = styled.div`
  display: flex;
`;

// Play, pause, eject and next: grey without a tape, in their own color ($ink: play, pause,
// eject or next) with one. The wrapper grows under the pointer; the key itself is slanted.
export const KeyBox = styled.div`
  transition: transform .15s;
  @media (hover: hover) {
    &:hover { transform: scale(1.1); }
  }
  &:active { transform: scale(.9); }
  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;
export const Key = styled.button`
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  width: ${(p) => p.$width || '4rem'};
  height: 2rem;
  border-radius: ${(p) => p.$round || '.5rem'};
  border-bottom: outset .3rem var(--btn-edge);
  border-right: outset .3rem var(--btn-edge);
  transform: skew(-30deg, 0deg);
  background-color: ${(p) => (p.$ink ? `var(--${p.$ink})` : 'var(--btn)')};
  color: ${(p) => (p.$ink ? `var(--${p.$ink}-ink)` : 'var(--btn-ink)')};
  &:disabled { cursor: default; }
`;

export const Deck = styled.div`
  width: 17rem;
  height: 9rem;
  background: var(--radio);
  margin-top: auto;
  border: outset .4rem var(--radio-edge);
  border-radius: 1rem;
  display: flex;
  justify-content: flex-start;
  padding: 1rem;
  overflow: hidden;
  align-self: flex-start;
`;

export const DeckInset = styled.div`
  width: 16rem;
  height: 100%;
  background: var(--radio-inset);
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-left: .5rem;
`;

export const Slot = styled.div`
  width: 100%;
  height: 4rem;
  background: var(--slot);
  border-radius: .3rem;
  border-left: inset .5rem var(--radio-edge);
  border-bottom: inset .5rem var(--radio-edge);
  color: var(--slot-ink);
  display: flex;
  justify-content: center;
  align-items: center;
`;

export const Screen = styled.div`
  position: relative;
  /* the LCD fills it; its corners leave room for the buttons below */
  padding: .15rem .35rem .2rem;
  width: 75%;
  height: 4rem;
  background: var(--screen);
  margin-bottom: 1rem;
  color: var(--screen-ink);
  display: flex;
  justify-content: center;
  align-items: center;
  font-family: var(--screen-font);
  font-size: .7rem;
  line-height: 1.25;
  text-align: center;
`;

// Lit in a corner of the screen, like a display segment: the plus (top left), cast or AirPlay
// (top right), recently played (bottom right).
export const Segment = styled.button`
  position: absolute;
  ${(p) => (p.$at || 'top right').split(' ').map((side) => `${side}: .15rem;`).join(' ')}
  width: 1.3rem;
  height: 1.3rem;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: .25rem;
  background: none;
  color: inherit;
  font-size: .8rem;
  text-decoration: none;
  cursor: pointer;

  &:hover, &:focus-visible, &[aria-expanded="true"] {
    background: color-mix(in srgb, currentColor 15%, transparent);
  }

  &[data-cast="connecting"] {
    animation: sbc-cast-blink 1s steps(2, start) infinite;
  }
  @keyframes sbc-cast-blink {
    to { visibility: hidden; }
  }
  @media (prefers-reduced-motion: reduce) {
    &[data-cast="connecting"] { animation: none; opacity: .6; }
  }
`;

// A second screen that slides up out of the radio (Panels.component).
export const Sheet = styled.div`
  position: absolute;
  z-index: 60;
  left: 1rem;
  right: 1rem;
  bottom: calc(100% + .4rem);
  max-height: min(19rem, 45vh);
  overflow-y: auto;
  overscroll-behavior: contain;
  /* in the screen's ink, not the system's white */
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, currentColor 45%, transparent) transparent;
  box-sizing: border-box;
  padding: .6rem .7rem;
  border: outset .3rem var(--radio-edge);
  border-radius: .6rem;
  background: var(--screen);
  color: var(--screen-ink);
  font-family: var(--screen-font);
  font-size: .75rem;
  line-height: 1.3;
  text-align: left;
  outline: none;
  animation: sbc-sheet .2s ease-out;

  h2 {
    margin: 0 0 .35rem;
    font: inherit;
    letter-spacing: .08em;
    text-transform: uppercase;
    opacity: .75;
  }
  p { margin: .35rem 0; }
  ol { list-style: none; margin: 0; padding: 0; }
  li {
    display: flex;
    align-items: center;
    gap: .5rem;
    border-top: 1px dotted color-mix(in srgb, currentColor 40%, transparent);
  }
  li span { flex: 1; min-width: 0; overflow-wrap: anywhere; padding: .3rem 0; }
  li button {
    position: static;
    flex: none;
    /* big enough for a thumb */
    width: 2.2rem;
    height: 2.2rem;
    font-size: 1rem;
  }
  a, .sheet-action {
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    padding: .3rem 0;
    text-decoration: underline;
    cursor: pointer;
  }

  /* the normal page doesn't scroll, so the whole list has to fit: above the radio (about 20rem
     tall), or beside it on a phone held sideways. The portal scrolls and has its own place for it. */
  html:not([data-layout="portal"]) & {
    max-height: min(19rem, 45vh, 100dvh - 21rem);
    @media (max-height: 600px) and (orientation: landscape) {
      left: auto;
      right: calc(100% + .6rem);
      bottom: 0;
      width: min(19rem, 100vw - 26rem);
      max-height: min(19rem, 100dvh - 3rem);
    }
  }

  @keyframes sbc-sheet {
    from { transform: translateY(1rem); opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;
