import React from 'react';
import styled, { keyframes } from 'styled-components';

// The pirate theme's TV between programs: Austin's red flag as block characters, in place
// of the sunset (TapeSunset). The skull and crossbones is the one traced from the flag's scan
// (scripts/flag-art.cjs), cut into 64 columns of half blocks by scripts/ansi-flag.cjs.
// The red fabric under two layers of text: its folds drifting by, the cream print on top.
const SKULL = [
  "",
  "",
  "                            ▄▄▄▄▄▄▄",
  "                        ▄████████████▄▄",
  "                      ▄█████████████████▄",
  "                     █████████████████████",
  "                    ██████████████████████▄",
  "                    ███████████████████████",
  "                    ███████████████████████",
  "                    █████▀▀▀███████▀ ▀▀████",
  "                    ████     ▀████     ▀██▀",
  "                     ███      ████      ██",
  "                      ██▄    █████▄    ██",
  "                      ▀███████▀ ▀████████",
  "                       ▀██████   ██████▀",
  "                           █████████",
  "                            ▀█████▀",
  "                          █         ▄█",
  "                    ▄     ▀██▄▄▄▄▄███",
  "                   ███▄    ▀███████▀      ▄██▄",
  "                   █████▄              ▄▄████",
  "                   ▀▀▀▀ ▀██▄        ▄▄█▀▀▀▀███",
  "                           ▀▀█▄▄▄▄██▀",
  "                             █████",
  "                          ▄██▀▀  ▀██▄",
  "                   ▄▄▄▄██▀▀         ▀█▄▄▄▄",
  "                  ██████              ▀█████▄",
  "                   ▀▀███               ████▀▀",
  "                                        ▀",
  "",
].map((row) => row.padEnd(64)).join('\n');

const COLS = 64;
const ROWS = 30;

// the folds: slanted bands of shade, three screens wide (fonts run narrow) so sliding one screen over loops
const SHADE = ' ░▒▓';
const FOLDS = Array.from({ length: ROWS }, (_, y) => Array.from({ length: COLS * 3 }, (_, x) => {
  const i = (1 + Math.sin((2 * Math.PI * (x + Math.floor(y / 2))) / 32)) / 2;
  return SHADE[i < 0.5 ? 0 : i < 0.72 ? 1 : i < 0.9 ? 2 : 3];
}).join('')).join('\n');

const TapeFlag = () => (
  <Field className="sbc-tv-flag">
    <Folds aria-hidden>{FOLDS}</Folds>
    <Print role="img" aria-label="A red flag with a smiling skull and crossbones" $color="#f0e4d8">{SKULL}</Print>
  </Field>
);

// one screen of the folds, a column at a time
const drift = keyframes`
  from { transform: none; }
  to { transform: translateX(-33.333%); }
`;

const rise = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`;

// the TV's glass, filled with the fabric. A column is about .6em, so 64 of them about fill it
const Field = styled.div`
  position: absolute;
  inset: 0;
  container-type: inline-size;
  overflow: hidden;
  display: none;
  background: #b46f68;
  animation: ${rise} 1.2s ease-out;
  @media (prefers-reduced-motion: reduce) { animation: none; }
`;

const Layer = styled.pre`
  position: absolute;
  top: 0;
  left: 0;
  margin: 0;
  font-family: Consolas, 'DejaVu Sans Mono', ui-monospace, monospace;
  font-size: calc(100cqw / ${COLS} / .62);
  line-height: 1;
  white-space: pre;
  color: ${(p) => p.$color};
`;

const Folds = styled(Layer)`
  color: rgb(40 8 8 / .55);
  animation: ${drift} 9s steps(${COLS}) infinite;
  @media (prefers-reduced-motion: reduce) { animation: none; }
`;

// the print, centred whatever the font's column width
const Print = styled(Layer)`
  right: 0;
  text-align: center;
`;

export default TapeFlag;
