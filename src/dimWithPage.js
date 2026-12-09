import { css, keyframes } from 'styled-components';

// For pieces that sit above the page's dim layer (the sbc-dim layer in Player, z-index auto),
// so it doesn't reach them: they dim themselves along with the page while a tape is in the
// radio, and pulse on the same 4 s beat as the page (Player.css reflect) while it plays.
// Good for a screen left on a station. Under the pointer they light back up.
const reflect = keyframes`
  0%, 100% { filter: brightness(.5); }
  50% { filter: brightness(.8); }
`;

export const dimWithPage = css`
  transition: filter .4s ease;
  .sbc-app:has(.sbc-radio[data-loaded="yes"]) & {
    filter: brightness(.5);
  }
  .sbc-app:has(.sbc-radio[data-phase="playing"]) & {
    animation: ${reflect} 4s infinite;
  }
  /* as specific as the rules above, so it wins over them */
  .sbc-app:has(.sbc-radio) &:hover,
  .sbc-app:has(.sbc-radio) &:focus-within {
    filter: none;
    animation: none;
  }
  @media (prefers-reduced-motion: reduce) {
    animation: none !important;
  }
`;
