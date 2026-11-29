// The radio's sound, shared with the TV's visualizer.
//
// The radio registers its <audio> element. The first time the visualizer asks for it, the
// element is routed through the browser's audio engine (Web Audio) so the visualizer can
// read it; from then on the radio plays through that engine. Until then nothing changes.
// This only works because Icecast sends Access-Control-Allow-Origin: * and the element has
// crossOrigin="anonymous"; without those the browser would give the visualizer silence.

let element = null;
let context = null;
let source = null;

export const registerRadioAudio = (el) => {
  element = el;
};

// { context, source } to connect a visualizer to, or null if the browser can't do it
export const tapRadioAudio = () => {
  if (!element) return null;
  if (!context) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    context = new AudioContext();
    source = context.createMediaElementSource(element);
    source.connect(context.destination);
  }
  // created or left suspended before a click: wake it, or the radio would go quiet
  if (context.state === 'suspended') context.resume().catch(() => {});
  return { context, source };
};
