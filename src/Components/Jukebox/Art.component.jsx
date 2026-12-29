import React from 'react';

// A small picture of the wall box, for the portal. The colors come from the theme (themes/jukebox.css).
export const Jukebox = () => (
  <svg className="sbc-juke-art" viewBox="0 0 120 134" aria-hidden="true">
    <rect className="juke-body" x="3" y="3" width="114" height="128" rx="12" />
    <path className="juke-crest" d="M3 27V15A12 12 0 0 1 15 3h90a12 12 0 0 1 12 12v12Z" />
    <rect className="juke-window" x="11" y="32" width="98" height="13" rx="2" />
    <path className="juke-tube juke-tube-1" d="M18 38.500h46" />
    <rect className="juke-disc" x="11" y="49" width="98" height="43" rx="3" />
    {[0, 1, 2, 3, 4].flatMap((row) => [0, 1].map((col) => (
      <rect key={`${row}${col}`} className="juke-strip" x={14 + col * 47} y={52 + row * 7.7} width="45" height="6" rx="1" />
    )))}
    {[0, 1].flatMap((row) => Array.from({ length: 10 }, (_, i) => <rect key={`${row}${i}`} className={row ? 'juke-strip' : 'juke-key'} x={12 + i * 9.8} y={97 + row * 9} width="7.6" height="6.4" rx="1.5" />))}
    <circle className="juke-label" cx="17" cy="122" r="4.5" />
    <circle className="juke-key" cx="103" cy="122" r="4.5" />
  </svg>
);
