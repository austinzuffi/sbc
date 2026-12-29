import React from 'react';
import skull from '../../Images/pirate/skull.svg';

// The three things the jukebox can look like. The colors come from the theme (themes/jukebox.css).

// An arched jukebox: tubes of light around it, the records on top, the title strips, the grille.
export const Jukebox = () => (
  <svg className="sbc-juke-art" viewBox="0 0 120 160" aria-hidden="true">
    <path className="juke-body" d="M8 156V60a52 52 0 0 1 104 0v96Z" />
    <path className="juke-tube juke-tube-1" d="M16 150V60a44 44 0 0 1 88 0v90" />
    <path className="juke-tube juke-tube-2" d="M25 150V61a35 35 0 0 1 70 0v89" />
    <path className="juke-window" d="M33 78V61a27 27 0 0 1 54 0v17Z" />
    <g className="juke-disc">
      <circle cx="60" cy="62" r="19" />
      <circle className="juke-groove" cx="60" cy="62" r="14.5" />
      <circle className="juke-groove" cx="60" cy="62" r="11" />
      <circle className="juke-label" cx="60" cy="62" r="6.5" />
      <path className="juke-mark" d="M60 57v3" />
    </g>
    <rect className="juke-panel" x="31" y="82" width="58" height="24" rx="2" />
    {[0, 1, 2].flatMap((row) => [0, 1].map((col) => (
      <rect key={`${row}${col}`} className="juke-strip" x={34 + col * 27} y={85 + row * 6.6} width="25" height="4.6" rx=".8" />
    )))}
    {[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={i} className="juke-key" x={32 + i * 8.2} y="109" width="6.4" height="4.5" rx="1" />)}
    <path className="juke-grille" d="M33 118h54v32H33Z" />
    <path className="juke-bars" d="M40 118v32M47 118v32M54 118v32M66 118v32M73 118v32M80 118v32" />
    <path className="juke-crest" d="M60 121l4 8.5 9 1-6.600 6.200 1.800 9.300-8.200-4.600-8.200 4.600 1.800-9.300-6.600-6.200 9-1Z" />
    <path className="juke-foot" d="M5 150h110v8H5Z" />
  </svg>
);

// The aux cord: a jack plug on a cable, in square pixels like the rest of ansi.
export const Aux = () => (
  <svg className="sbc-aux-art" viewBox="0 0 32 20" shapeRendering="crispEdges" aria-hidden="true">
    <path className="aux-tip" d="M0 9h2v2H0zM2 8h3v4H2z" />
    <path className="aux-ring" d="M5 9h1v2H5zM6 8h3v4H6zM9 9h1v2H9zM10 8h4v4h-4z" />
    <path className="aux-grip" d="M14 6h9v8h-9zM23 7h2v6h-2z" />
    <path className="aux-ridge" d="M16 7h1v6h-1zM18 7h1v6h-1zM20 7h1v6h-1z" />
    <path className="aux-cord" d="M25 9h4v2h-4zM29 10h2v5h-2zM21 15h9v2h-9zM20 16h2v3h-2z" />
  </svg>
);

// The flag's own skull, sending.
export const Pirate = () => (
  <span className="sbc-pirate-art" aria-hidden="true">
    <svg viewBox="0 0 100 60">
      <path d="M31 12a26 26 0 0 0 0 36M22 5a37 37 0 0 0 0 50M13 -2a48 48 0 0 0 0 64" />
      <path d="M69 12a26 26 0 0 1 0 36M78 5a37 37 0 0 1 0 50M87 -2a48 48 0 0 1 0 64" />
    </svg>
    <img src={skull} alt="" />
  </span>
);

const ART = { aux: Aux, pirate: Pirate, jukebox: Jukebox };
const Art = ({ front }) => {
  const Picture = ART[front];
  return <Picture />;
};
export default Art;
