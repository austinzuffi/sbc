import { canHearRadio, listenToRadio } from './radioAudio';

// Bar levels (0..1) from the sound actually coming out of the radio, for the meters that draw
// it: the tape's equalizer (EtchEq) and the ansi screen's graph (AnsiLcd).
//
// mode: 'off' (nothing runs), 'live' (the radio plays in this page) or 'cast' (it plays on a
// Chromecast, so there's nothing here to hear: a slow, gentle wave instead). Where the page
// can't hear the radio without risking playback (iPhones, see radioAudio.js) 'live' gets the
// gentle wave too.
//
// startLevels calls draw(levels, still) at most fps times a second (a few times a second for
// prefers-reduced-motion, with no glide), skipping frames while everything already lies flat.
// It returns the function that stops it.

const LOW_HZ = 45;
const HIGH_HZ = 14000;
const FPS = 30;
const FPS_REDUCED = 4;
const QUIET = 0.05;      // below this everything counts as silence
// Music has less energy the higher it goes, so the right-hand bars would hardly move; the
// highest band is lifted this much (on the analyser's decibel scale), the ones between less.
const TILT = 0.28;

// which FFT bins make up each band: spaced evenly by pitch, not by Hz
const bandBins = (analyser, bands) => {
  const hzPerBin = analyser.context.sampleRate / analyser.fftSize;
  const edges = Array.from({ length: bands + 1 }, (_, i) => LOW_HZ * (HIGH_HZ / LOW_HZ) ** (i / bands));
  return edges.slice(0, -1).map((lo, i) => {
    const a = Math.max(1, Math.floor(lo / hzPerBin));
    const b = Math.max(a + 1, Math.ceil(edges[i + 1] / hzPerBin));
    return [a, b];
  });
};

export const startLevels = ({ bands, mode, draw, fps = FPS }) => {
  if (mode === 'off') return () => {};
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gap = 1000 / (reduce ? FPS_REDUCED : fps);
  const hear = mode === 'live' && canHearRadio();
  const analyser = hear ? listenToRadio() : null;
  const bins = analyser ? bandBins(analyser, bands) : null;
  const data = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
  const levels = new Array(bands).fill(0);
  let frame = 0;
  let last = 0;
  let flat = true;

  const read = (now) => {
    if (analyser) {
      analyser.getByteFrequencyData(data);
      let loudest = 0;
      const next = bins.map(([a, b], i) => {
        let sum = 0;
        for (let j = a; j < b; j++) sum += data[j];
        const raw = sum / (b - a) / 255;
        loudest = Math.max(loudest, raw);
        return raw > 0.02 ? raw + TILT * (i / (bands - 1)) : 0;
      });
      next.forEach((v, i) => {
        const target = loudest < QUIET ? 0 : v ** 1.4;
        // bars jump up and fall back gently, like a real meter
        levels[i] = reduce || target > levels[i] ? target : levels[i] + (target - levels[i]) * 0.35;
      });
    } else {
      // nothing to hear: a low wave rolling slowly across
      const t = now / 1000;
      for (let i = 0; i < bands; i++) levels[i] = 0.18 + 0.12 * Math.sin(t * 1.6 - i * (0.55 * 18 / bands));
    }
  };

  const tick = (now) => {
    frame = requestAnimationFrame(tick);
    if (now - last < gap) return;
    last = now;
    read(now);
    const still = levels.every((v) => v < 0.01);
    if (still && flat) return;   // already lying flat: nothing to redraw
    flat = still;
    draw(levels, still);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
};
