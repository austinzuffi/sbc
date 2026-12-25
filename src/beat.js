// How hard the lows are hitting right now (0..1), passed from the radio's screen to a theme that
// moves with the music. The screen (RadioLcd) already works out the levels for its own graph, so
// this measures nothing again, and it costs nothing while no theme listens.

const LOWS = 4;   // the bands counted: the kick and the bass
let listener = null;

// fn(beat) about 20 times a second while the radio plays, fn(0) when it stops
export const onBeat = (fn) => {
  listener = fn;
  return () => { if (listener === fn) listener = null; };
};

export const tellBeat = (levels) => {
  if (!listener) return;
  let sum = 0;
  for (let i = 0; levels && i < LOWS; i++) sum += levels[i];
  listener(Math.min(1, sum / LOWS));
};
