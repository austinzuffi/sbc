import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import TapeSunset from '../TapeSunset.component';
import TapeFlag from '../TapeFlag.component';
import useClock from './clock';
import Requests from './Requests.component';

// only downloaded when the visualizer channel first comes on
const Visualizer = lazy(() => import('./Visualizer.component'));

// The VCR's tape keys (classic and pirate) are a remote for the radio: they send sbc:remote,
// which Radio.component acts on. Stop and record are only for show.
const TRANSPORT = [
  ['◀◀', 'Rewind: find this song on Spotify (admins: grab its album onto pioneer)', 'rewind'],
  ['▶', 'Play the radio', 'play'],
  ['▶▶', 'Next song, for everyone listening', 'next'],
  ['■'],
  ['❚❚', 'Pause the radio', 'pause'],
  ['●'],
];
const remote = (action) => window.dispatchEvent(new CustomEvent('sbc:remote', { detail: action }));

// the jukebox's menu, with a number to press for every song (Requests)
const REQUESTS = { id: 'requests', kind: 'requests', station: 'REQUESTS' };
// the last channel is always the visualizer, drawn from the radio
const VISUALIZER = { id: 'visualizer', kind: 'visualizer', station: 'VISUALIZER' };


// A television for the video streams (Icecast mounts that send video/webm), plus the jukebox's
// request channel and a visualizer channel that dances to the radio. It's on from the start, on the visualizer:
// the sunset while the radio is off, MilkDrop once it plays. CH steps through the channels,
// and the sound starts off so it doesn't talk over the radio.
const TV = ({ channels: videoChannels, radioOn, jukebox }) => {
  const videoRef = useRef(null);
  const glassRef = useRef(null);
  const clickTimer = useRef(null);
  const [power, setPower] = useState(true);
  // off, the VCR shows the time
  const time = useClock();
  // a theme can hide the TV where it has no room (oil does); then it stops drawing and playing
  const setRef = useRef(null);
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const size = new ResizeObserver(([e]) => setShown(e.contentRect.width > 0));
    size.observe(setRef.current);
    return () => size.disconnect();
  }, []);
  const [sound, setSound] = useState(false);
  const [channelId, setChannelId] = useState(VISUALIZER.id);
  // true once the video is actually showing
  const [picture, setPicture] = useState(false);
  // how many times the channel knob has been clicked; it turns even when nothing is on
  const [clicks, setClicks] = useState(0);
  // counts clicks on the visualizer's picture, each one asks for the next preset
  const [presetClicks, setPresetClicks] = useState(0);

  const channels = [...videoChannels, REQUESTS, VISUALIZER];
  const channel = channels.find((c) => c.id === channelId) || channels[0];
  const number = channels.indexOf(channel) + 1;
  const visualizer = power && shown && channel.kind === 'visualizer';
  const requests = power && shown && channel.kind === 'requests';
  const url = power && shown && channel.url ? channel.url : null;

  useEffect(() => {
    const video = videoRef.current;
    setPicture(false);
    if (!url) return undefined;

    let timer;
    let attempts = 0;
    const connect = () => {
      video.src = url;
      const started = video.play();
      if (started) started.catch(() => {});
    };
    // the stream ended or broke: show static and keep trying, up to 15s apart
    const again = () => {
      setPicture(false);
      clearTimeout(timer);
      timer = setTimeout(connect, Math.min(15000, 1000 * 2 ** attempts));
      attempts += 1;
    };
    const onPlaying = () => {
      attempts = 0;
      setPicture(true);
    };
    video.addEventListener('playing', onPlaying);
    video.addEventListener('error', again);
    video.addEventListener('ended', again);
    connect();

    return () => {
      clearTimeout(timer);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('error', again);
      video.removeEventListener('ended', again);
      video.removeAttribute('src');
      video.load();
    };
  }, [url]);

  // double-click the picture for full screen, and again (or Esc) to come back
  const toggleFullScreen = () => {
    clearTimeout(clickTimer.current);
    if (document.fullscreenElement) {
      document.exitFullscreen();
      return;
    }
    // the visualizer goes full screen with its glass, a video by itself
    const el = visualizer || requests ? glassRef.current : picture ? videoRef.current : null;
    if (el && el.requestFullscreen) el.requestFullscreen().catch(() => {});
  };

  // a single click on the visualizer is the next preset; wait a moment in case it's a double-click
  const onGlassClick = () => {
    if (!visualizer || !radioOn) return;
    clearTimeout(clickTimer.current);
    clickTimer.current = setTimeout(() => setPresetClicks((n) => n + 1), 250);
  };
  useEffect(() => () => clearTimeout(clickTimer.current), []);

  const nextChannel = () => {
    setClicks(clicks + 1);
    setChannelId(channels[number % channels.length].id);
  };

  let message = '';
  if (visualizer && !radioOn) message = 'PLAY THE RADIO';
  else if (power && url && !picture) message = `TUNING CH ${number}`;
  // over the sunset the words sit small at the top, out of the sun's way
  const showing = visualizer ? radioOn : requests || picture;

  return (
    <Set className="sbc-tv" ref={setRef} data-power={power ? 'on' : 'off'}>
      <Antenna className="sbc-tv-antenna" $tilt={-28} />
      <Antenna className="sbc-tv-antenna" $tilt={24} />
      <Cabinet className="sbc-tv-cabinet">
        <Tube className="sbc-tv-tube">
          <Glass
            ref={glassRef}
            className="sbc-tv-glass"
            $on={power}
            onClick={onGlassClick}
            onDoubleClick={toggleFullScreen}
            title={visualizer && radioOn ? 'Click for the next picture, double-click for full screen'
              : picture || requests ? 'Double-click for full screen' : undefined}
          >
            {/* between programs: the sunset, or in the pirate theme the flag (pirate.css picks) */}
            {power && !showing && <><TapeSunset fill /><TapeFlag /></>}
            <Picture ref={videoRef} muted={!sound} playsInline $show={picture && !visualizer} />
            {visualizer && radioOn && (
              <Suspense fallback={null}><Visualizer nextPreset={presetClicks} /></Suspense>
            )}
            {requests && <Requests {...jukebox} />}
            {power && showing && !requests && <Osd className="sbc-tv-osd">{`CH ${number} ${channel.station || ''}`}</Osd>}
            {message && <Osd className="sbc-tv-osd" role="status">{message}</Osd>}
            <Glare />
          </Glass>
        </Tube>
        {/* the VCR under the screen: only the classic and pirate TV show it (themes/vcr.css) */}
        <div className="sbc-tv-deck" aria-hidden>
          <div className="sbc-tv-slot"><div className="sbc-tv-flap" /></div>
          <div className="sbc-tv-led">{power ? `CH ${String(number).padStart(2, '0')}` : time}</div>
        </div>
        <Panel className="sbc-tv-panel">
          <Knob className="sbc-tv-knob" type="button" aria-label="Next channel" title="Next channel" onClick={nextChannel} $turn={clicks * 40}>
            <KnobMark className="sbc-tv-knob-mark" />
          </Knob>
          <Label className="sbc-tv-label">CH</Label>
          <Switch className="sbc-tv-switch" type="button" aria-label={sound ? 'Turn the TV sound off' : 'Turn the TV sound on'} aria-pressed={sound} $on={sound} onClick={() => setSound(!sound)} />
          <Label className="sbc-tv-label">SOUND</Label>
          <Grille className="sbc-tv-grille" />
          <Power className="sbc-tv-power" type="button" aria-label={power ? 'Turn the TV off' : 'Turn the TV on'} aria-pressed={power} $on={power} onClick={() => setPower(!power)} />
          <Label className="sbc-tv-label">POWER</Label>
          <div className="sbc-tv-transport">
            {TRANSPORT.map(([key, label, action]) => (action
              ? <button key={key} type="button" aria-label={label} title={label} onClick={() => remote(action)}>{key}</button>
              : <span key={key} aria-hidden>{key}</span>))}
          </div>
        </Panel>
      </Cabinet>
      <Feet className="sbc-tv-feet"><Foot className="sbc-tv-foot" /><Foot className="sbc-tv-foot" /></Feet>
    </Set>
  );
};


const Set = styled.div`
  order: 1;
  position: relative;
  z-index: 11;
  align-self: flex-end;
  margin: 0 auto 0 1.5rem;
  padding-top: 4rem;
  display: flex;
  flex-direction: column;
  align-items: center;
`;

const Antenna = styled.div`
  position: absolute;
  top: .3rem;
  left: 50%;
  width: .25rem;
  height: 4.5rem;
  background: var(--antenna);
  border-radius: .2rem;
  transform-origin: bottom center;
  transform: rotate(${(props) => props.$tilt}deg);
`;

const Cabinet = styled.div`
  display: flex;
  align-items: stretch;
  width: 19.2rem;
  padding: .9rem;
  background: var(--tv);
  border: outset .3rem var(--tv-edge);
  border-radius: 1.5rem 1.5rem 1rem 1rem;
`;

const Tube = styled.div`
  flex: 1;
  padding: .6rem;
  background: var(--tv-inset);
  border: inset .3rem var(--tv-edge);
  border-radius: 1rem;
`;

const Glass = styled.div`
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  border-radius: 12% / 14%;
  background: ${(props) => (props.$on ? '#0b0b0b' : '#23272b')};

  /* the visualizer full screen: the whole screen, not the TV's rounded glass */
  &:fullscreen {
    border-radius: 0;
    aspect-ratio: auto;
  }
`;

const Picture = styled.video`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  &:fullscreen { object-fit: contain; background: black; }
  visibility: ${(props) => (props.$show ? 'visible' : 'hidden')};
`;

const Osd = styled.div`
  position: absolute;
  top: .7rem;
  left: 1rem;
  font-family: 'Press Start 2P', cursive;
  font-size: .5rem;
  color: var(--osd);
  text-shadow: 0 0 .2rem black;
`;

const Glare = styled.div`
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(135deg, rgb(255, 255, 255, .18) 0%, rgb(255, 255, 255, 0) 35%);
`;

const Panel = styled.div`
  width: 4.5rem;
  margin-left: .8rem;
  display: flex;
  flex-direction: column;
  align-items: center;
`;

const Label = styled.div`
  margin: .2rem 0 .6rem;
  font-family: 'Press Start 2P', cursive;
  font-size: .35rem;
  color: var(--tv-label);
`;

const Knob = styled.button`
  width: 3rem;
  height: 3rem;
  padding: 0;
  border-radius: 50%;
  background: var(--knob);
  border: outset .3rem var(--knob-edge);
  cursor: pointer;
  display: flex;
  justify-content: center;
  transform: rotate(${(props) => props.$turn}deg);
  transition: transform .2s;
`;

const KnobMark = styled.div`
  width: .25rem;
  height: 1rem;
  background: var(--btn-ink);
  border-radius: .2rem;
`;

const Switch = styled.button`
  width: 2.6rem;
  height: 1.2rem;
  padding: 0;
  border-radius: .4rem;
  border: outset .2rem var(--btn-edge);
  cursor: pointer;
  background: ${(props) => (props.$on ? 'var(--switch-on)' : 'var(--btn)')};
`;

const Grille = styled.div`
  flex: 1;
  width: 3.2rem;
  min-height: 1.5rem;
  margin-bottom: .6rem;
  background: repeating-linear-gradient(var(--tv-dark) 0 .2rem, transparent .2rem .5rem);
`;

const Power = styled.button`
  width: 1.8rem;
  height: 1.8rem;
  padding: 0;
  border-radius: 50%;
  border: outset .25rem var(--btn-edge);
  cursor: pointer;
  background: ${(props) => (props.$on ? 'var(--power-on)' : 'var(--btn)')};
`;

const Feet = styled.div`
  width: 14rem;
  display: flex;
  justify-content: space-between;
`;

const Foot = styled.div`
  width: 2.5rem;
  height: .8rem;
  background: var(--tv-foot);
  border-radius: 0 0 .5rem .5rem;
`;

export default TV;
