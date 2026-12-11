import React from 'react';
import styled, { keyframes } from 'styled-components';

// The tape sunset from the ANSI block-art study: what shows when there's nothing to show.
// The TV between programs, in place of snow (12/10: "off is the sunset, on is milkdrop"),
// and the middle of the room when no tapes are on air. Text only, so it scales.
const SUNSET = [
  '                         ██████████████',
  '                     ██████████████████████',
  '                  ████████████████████████████',
  '                ████████████████████████████████',
  '              ████████████████████████████████████',
  '             ██████████████████████████████████████',
  '            ▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀',
  '           ██████████████████████████████████████████',
  '           ▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀',
  '          ▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀',
  '          ▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄',
  ' ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░',
  '▒░'.repeat(32),
  '▒'.repeat(64),
  '▓▓▓▒'.repeat(16),
  '▓'.repeat(64),
  '█'.repeat(64),
].map((row) => row.padEnd(64)).join('\n');

// fill: cover the parent edge to edge (the TV's glass), the sun on a night sky along the bottom.
// Otherwise just the sun, sized to the room.
const TapeSunset = ({ fill = false }) => {
  const sun = <Sun role="img" aria-label="A striped sun setting over a dithered horizon" $fill={fill}>{SUNSET}</Sun>;
  return fill ? <Sky className="sbc-sunset">{sun}</Sky> : <Alone className="sbc-sunset">{sun}</Alone>;
};

const rise = keyframes`
  from { transform: translateY(8%); opacity: 0; }
  to { transform: none; opacity: 1; }
`;

const Sky = styled.div`
  position: absolute;
  inset: 0;
  container-type: inline-size;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding-bottom: 4%;
  background: radial-gradient(ellipse at 50% 75%, #3b2a66 0%, #15121c 70%);
`;

const Alone = styled.div`
  display: flex;
  justify-content: center;
  pointer-events: none;
`;

// 64 columns of block characters, each .6em wide; the colours ride on the characters only
const Sun = styled.pre`
  margin: 0;
  font-family: Consolas, 'DejaVu Sans Mono', ui-monospace, monospace;
  font-size: ${(p) => (p.$fill ? 'calc(100cqw / 64 / .62)' : 'clamp(5px, .9vw, 13px)')};
  line-height: 1;
  white-space: pre;
  background: linear-gradient(180deg, #ffd36e 0%, #ff9a5c 30%, #ff7ad9 62%, #8a6cff 72%, #3b2a66 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: ${rise} 1.2s ease-out;
  @media (prefers-reduced-motion: reduce) { animation: none; }
`;

export default TapeSunset;
