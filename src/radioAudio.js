// The radio's sound, shared with the TV's visualizer and the tape's equalizer.
//
// The radio registers its <audio> element. The first time the TV's visualizer asks for it, the
// element is routed through the browser's audio engine (Web Audio) so the visualizer can
// read it; from then on the radio plays through that engine. Until then nothing changes.
// This only works because Icecast sends Access-Control-Allow-Origin: * and the element has
// crossOrigin="anonymous"; without those the browser would give the visualizer silence.
//
// The equalizer only listens, and must not change how the radio plays: sound routed through
// Web Audio stops when a phone locks (iPhones above all). So it listens to a copy of the
// sound (captureStream, in Chrome and on Android) where it can. Where it can't, it routes the
// element like the TV does, but only on computers; on phones it reports that it can't hear.

let element = null;
let context = null;
let source = null;     // the element, routed through Web Audio (TV visualizer)
let copy = null;       // a copy of the element's sound (captureStream)
let hub = null;       // what the listeners hear: the copy, or else the routed element
let analyser = null;

export const registerRadioAudio = (el) => {
  if (!el || el === element) return;
  element = el;
  // a new stream (reconnect, Next, another tape) means a new copy for the equalizer
  el.addEventListener('playing', () => { if (hub && (copy || !source) && canCopy()) refreshCopy(); });
};

const getContext = () => {
  if (!context) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    context = new AudioContext();
  }
  // created or left suspended before a click: wake it, or the radio would go quiet
  if (context.state === 'suspended') context.resume().catch(() => {});
  return context;
};

// { context, source } to connect a visualizer to, or null if the browser can't do it
export const tapRadioAudio = () => {
  if (!element || !getContext()) return null;
  if (!source) {
    source = context.createMediaElementSource(element);
    source.connect(context.destination);
    // the listeners were hearing nothing yet: the element itself will do
    if (hub && !copy) source.connect(hub);
  }
  return { context, source };
};

const canCopy = () => !!(element && typeof element.captureStream === 'function');
// a phone or tablet: no mouse
const isTouch = () => window.matchMedia && !window.matchMedia('(pointer: fine)').matches;

// Can the page listen to the radio in this browser without risking playback?
// Safari (AirPlay) is left alone too: sound routed through Web Audio wouldn't reach the AirPlay
// speaker, so its equalizer shows the gentle wave instead.
const airplayBrowser = () => typeof window !== 'undefined' && !!window.WebKitPlaybackTargetAvailabilityEvent;
export const canHearRadio = () => !!element && (canCopy() || !!source || (!isTouch() && !airplayBrowser()));

// a fresh copy of the element's sound into the hub (a new stream needs a new copy)
const refreshCopy = () => {
  try {
    const stream = element.captureStream();
    if (!stream.getAudioTracks().length) return !!copy;
    if (copy) copy.disconnect();
    copy = context.createMediaStreamSource(stream);
    copy.connect(hub);
    return true;
  } catch {
    return false;
  }
};

// { context, node }: a node carrying the radio's sound, for listeners only (nothing connected
// to it is heard), or null where the page can't listen without risking playback. Call again
// when the radio starts playing.
export const radioNode = () => {
  if (!canHearRadio() || !getContext()) return null;
  if (!hub) hub = context.createGain();
  if (source && !copy) {
    // the TV already routes the element: listen to it directly
    try { source.connect(hub); } catch { /* already connected */ }
  } else if (canCopy()) {
    // nothing playing yet: the copy is made when it starts (see registerRadioAudio)
    refreshCopy();
  } else if (!tapRadioAudio()) {
    // a computer without captureStream (Safari, Firefox): route the element as the TV does
    return null;
  }
  return { context, node: hub };
};

// An AnalyserNode listening to the radio (the tape's equalizer), or null as above.
export const listenToRadio = () => {
  const r = radioNode();
  if (!r) return null;
  if (!analyser) {
    analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.55;
    analyser.minDecibels = -85;
    analyser.maxDecibels = -20;
    hub.connect(analyser);
  }
  return analyser;
};
