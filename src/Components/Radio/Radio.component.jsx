import React, { useCallback, useEffect, useState, useRef } from 'react';

// components
import Cassette from '../Cassette/Cassette.component';
import VolumeKnob from './VolumeKnob.component';
import { registerRadioAudio } from '../../radioAudio';
import { startCast, useCast, requestCast, endCast, castLoad, castStop, castVolume, setCastPlayerListener } from '../../cast';

// libraries
import styled from 'styled-components';
import { motion } from "framer-motion";
import { GiPlayButton, GiPauseButton } from 'react-icons/gi';
import { MdEject, MdCast, MdCastConnected } from 'react-icons/md';

const VOLUME_KEY = 'sbc.volume';
const savedVolume = () => {
  try {
    const v = parseFloat(localStorage.getItem(VOLUME_KEY));
    return v >= 0 && v <= 1 ? v : 1;
  } catch {
    return 1;
  }
};

// phase: idle (stopped) -> connecting -> playing, and reconnecting whenever the stream is lost
const Radio = ({activeTrack, nothingOnAir, offAir, setActiveTrack, onPlayingChange}) => {
  const audioRef = useRef(null);
  const wantPlay = useRef(false);
  const timers = useRef({ retry: null, stall: null, attempts: 0 });
  const [phase, setPhase] = useState('idle');
  const [volume, setVolume] = useState(savedVolume);

  // Casting: while connected to a Chromecast the stream plays there instead of in the page,
  // and play / pause / eject / the volume knob work the Chromecast (see cast.js).
  const cast = useCast();
  const casting = cast.state === 'connected';
  const castingRef = useRef(casting);
  castingRef.current = casting;
  const reconnectRef = useRef(() => {});
  useEffect(() => { startCast(); }, []);

  const url = activeTrack ? activeTrack.url : null;
  const urlRef = useRef(url);
  urlRef.current = url;
  const stationRef = useRef(null);
  stationRef.current = activeTrack ? activeTrack.station : null;
  // a stream without a song title still shows something sensible
  const nowPlaying = activeTrack ? (activeTrack.title || activeTrack.station || 'Unknown track') : '';
  const station = activeTrack ? (activeTrack.station || 'Soft Boys Club Radio') : '';

  const clearTimers = () => {
    clearTimeout(timers.current.retry);
    clearTimeout(timers.current.stall);
  };

  // Always opens a new connection, so play after a pause is live radio and not an old buffer.
  const connect = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !urlRef.current) return;
    clearTimers();
    if (castingRef.current) {
      castLoad({ url: urlRef.current, station: stationRef.current }).catch(() => reconnectRef.current());
      return;
    }
    audio.src = urlRef.current;
    const started = audio.play();
    if (started) {
      started.catch((error) => {
        // the browser wants a tap first; any other failure arrives as an error event
        if (error && error.name === 'NotAllowedError') {
          wantPlay.current = false;
          setPhase('idle');
        }
      });
    }
  }, []);

  // The stream ended or broke (icecast restarted, the DJ dropped, the phone lost signal):
  // keep trying, waiting 1s, 2s, 4s ... up to 15s between tries, until it is back or someone hits pause.
  const reconnect = useCallback(() => {
    if (!wantPlay.current) return;
    clearTimers();
    setPhase('reconnecting');
    const delay = Math.min(15000, 1000 * 2 ** timers.current.attempts);
    timers.current.attempts += 1;
    timers.current.retry = setTimeout(connect, delay);
  }, [connect]);
  reconnectRef.current = reconnect;

  const play = useCallback(() => {
    if (!urlRef.current) return;
    wantPlay.current = true;
    timers.current.attempts = 0;
    setPhase('connecting');
    connect();
  }, [connect]);

  // Pause keeps the stream attached, so the phone keeps the notification with its play button.
  // Play after it still opens a new connection (see connect), so it picks up live radio.
  // While casting, pause stops the Chromecast's stream: play starts it fresh, as above.
  const pause = useCallback(() => {
    wantPlay.current = false;
    clearTimers();
    if (castingRef.current) castStop();
    else if (audioRef.current) audioRef.current.pause();
    setPhase('idle');
  }, []);

  // Eject or a tape swap: drop the connection too, which also clears the phone notification.
  const stop = useCallback(() => {
    wantPlay.current = false;
    clearTimers();
    if (castingRef.current) castStop();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    setPhase('idle');
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    const onPlaying = () => {
      clearTimers();
      timers.current.attempts = 0;
      setPhase('playing');
    };
    // out of audio with nothing arriving for 12 seconds counts as a lost stream
    const onWaiting = () => {
      if (!wantPlay.current) return;
      clearTimeout(timers.current.stall);
      timers.current.stall = setTimeout(reconnect, 12000);
    };
    // paused from outside the page, like headphones being unplugged
    const onPause = () => {
      if (wantPlay.current && !audio.ended && !audio.error && audio.getAttribute('src')) pause();
    };
    const onOnline = () => {
      if (wantPlay.current && audio.paused && !castingRef.current) {
        timers.current.attempts = 0;
        connect();
      }
    };
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('error', reconnect);
    audio.addEventListener('ended', reconnect);
    audio.addEventListener('pause', onPause);
    window.addEventListener('online', onOnline);
    return () => {
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('error', reconnect);
      audio.removeEventListener('ended', reconnect);
      audio.removeEventListener('pause', onPause);
      window.removeEventListener('online', onOnline);
    };
  }, [connect, reconnect, pause]);

  // the tape was ejected or swapped
  useEffect(() => stop, [url, stop]);

  // Connecting to a Chromecast moves the sound there: the page's stream is dropped and a loaded
  // tape starts on the Chromecast. Disconnecting leaves the radio stopped, not blaring locally.
  const wasCasting = useRef(casting);
  useEffect(() => {
    if (wasCasting.current === casting) return;
    wasCasting.current = casting;
    clearTimers();
    if (casting) {
      const audio = audioRef.current;
      if (audio && audio.getAttribute('src')) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      if (urlRef.current) play();
      else setPhase('idle');
    } else {
      wantPlay.current = false;
      setPhase('idle');
    }
  }, [casting, play]);

  // The Chromecast's own player: it decides when the radio is playing while casting.
  useEffect(() => {
    if (!casting) return undefined;
    setCastPlayerListener((state, idleReason) => {
      if (state === 'PLAYING') {
        if (!wantPlay.current) return;
        clearTimers();
        timers.current.attempts = 0;
        setPhase('playing');
      } else if (state === 'PAUSED') {
        // paused from the Google Home app or the phone's notification
        wantPlay.current = false;
        clearTimers();
        setPhase('idle');
      } else if (state === 'IDLE') {
        // the stream broke or ended on the Chromecast: retry like the page does
        if (wantPlay.current && (idleReason === 'ERROR' || idleReason === 'FINISHED')) reconnectRef.current();
        // stopped from Google Home, or by pause / eject here
        else if (idleReason === 'CANCELLED') {
          wantPlay.current = false;
          clearTimers();
          setPhase('idle');
        }
      }
    });
    return () => setCastPlayerListener(null);
  }, [casting]);

  // The knob: the page's own volume, or the Chromecast's while casting. Turning it while casting
  // sends the new level a few times a second at most; until the Chromecast confirms, the knob
  // shows where it was turned to.
  const [castTurn, setCastTurn] = useState(null);
  useEffect(() => { setCastTurn(null); }, [cast.volume, casting]);
  const volumeTimer = useRef({ last: 0, timer: null });
  const changeVolume = useCallback((v) => {
    if (!castingRef.current) { setVolume(v); return; }
    setCastTurn(v);
    const t = volumeTimer.current;
    clearTimeout(t.timer);
    const wait = 150 - (Date.now() - t.last);
    const send = () => { t.last = Date.now(); castVolume(v); };
    if (wait <= 0) send();
    else t.timer = setTimeout(send, wait);
  }, []);
  const knob = casting ? (castTurn ?? cast.volume ?? volume) : volume;

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
    try {
      localStorage.setItem(VOLUME_KEY, String(volume));
    } catch {
      // private browsing: the volume just isn't remembered
    }
  }, [volume]);

  const on = phase !== 'idle';
  useEffect(() => {
    onPlayingChange(on);
  }, [on, onPlayingChange]);

  // song title and play / pause on the lock screen and on headphone buttons
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.setActionHandler('play', play);
    navigator.mediaSession.setActionHandler('pause', pause);
    navigator.mediaSession.setActionHandler('stop', stop);
  }, [play, pause, stop]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !window.MediaMetadata) return;
    navigator.mediaSession.metadata = activeTrack ? new window.MediaMetadata({
      title: nowPlaying,
      artist: station,
      album: 'Soft Boys Club Radio',
      artwork: [{ src: '/android-chrome-256x256.png', sizes: '256x256', type: 'image/png' }]
    }) : null;
    navigator.mediaSession.playbackState = !activeTrack ? 'none' : on ? 'playing' : 'paused';
  }, [activeTrack === null, nowPlaying, station, on]);

  const speaker = cast.device || 'the speaker';
  // shown once Chrome has found a Cast device on the network
  const castable = ['available', 'connecting', 'connected'].includes(cast.state);
  const screen = !activeTrack
    ? (nothingOnAir ? 'Nothing on air right now' : 'Please load a tape!')
    : {
        idle: 'Press Play?',
        connecting: 'Tuning in...',
        playing: `Now Playing: ${nowPlaying}`,
        reconnecting: offAir ? 'This station went off air. Waiting for it...' : 'Lost the signal. Retrying...'
      }[phase];

  const PlayButton = activeTrack ? PlayActive : PlayInactive;
  const PauseButton = activeTrack ? PauseActive : PauseInactive;
  const EjectButton = activeTrack ? EjectActive : EjectInactive;

  return (
    <THEMEBODYGOTH id="radio-body" className="sbc-radio" data-phase={phase} data-loaded={activeTrack ? 'yes' : 'no'}>
      <RadioButtons id="radio-buttons" className="sbc-radio-buttons">
        <motion.div whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}>
          <PlayButton className="sbc-btn sbc-play" type="button" aria-label="Play" onClick={play}><GiPlayButton size='2em'/></PlayButton>
        </motion.div>
        <motion.div whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}>
          <PauseButton className="sbc-btn sbc-pause" type="button" aria-label="Pause" onClick={pause}><GiPauseButton size='2em' /></PauseButton>
        </motion.div>
        <motion.div whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}>
          <EjectButton className="sbc-btn sbc-eject" type="button" aria-label="Eject the tape" onClick={() => { stop(); setActiveTrack(null); }}>
            <MdEject size='2em' />
          </EjectButton>
        </motion.div>
      </RadioButtons>
      <VolumeKnob value={knob} onChange={changeVolume} label={casting ? 'Speaker volume' : 'Volume'} />
      <THEMERADIOMAINGOTH id="radio-insert" className="sbc-deck">
        <THEMERADIOINSERTGOTH id="insert-here" className="sbc-deck-inset">
          <THEMESCREENGOTH className="sbc-screen" $castable={castable}>
            <ScreenText role="status">{screen}</ScreenText>
            {castable && (
              <CastButton
                className="sbc-cast"
                type="button"
                data-cast={cast.state}
                aria-label={casting ? `Stop casting to ${speaker}` : 'Cast to a speaker or TV'}
                title={casting ? `Casting to ${speaker}. Click to stop.` : 'Cast'}
                onClick={casting ? endCast : requestCast}
              >
                {casting ? <MdCastConnected size="1.1em" /> : <MdCast size="1.1em" />}
              </CastButton>
            )}
          </THEMESCREENGOTH>
          {activeTrack ? <Cassette track={activeTrack} reduced={true} /> : <THEMEINSERTGOTH className="sbc-slot">------------------------------------</THEMEINSERTGOTH>}
        </THEMERADIOINSERTGOTH>
      </THEMERADIOMAINGOTH>
      {/* crossOrigin lets the TV's visualizer read the sound (see radioAudio.js) */}
      <audio ref={(el) => { audioRef.current = el; registerRadioAudio(el); }} preload="none" crossOrigin="anonymous" />
    </THEMEBODYGOTH>
  );
}

const RadioMain = styled.div`
  width: 17rem;
  height: 9rem;
  background: gray;
  margin-top: auto;
  border: outset .4rem darkgray;
  border-radius: 1rem;
  display: flex;
  justify-content: flex-start;
  padding: 1rem;
  overflow: hidden;
  align-self: flex-start;
`;

const THEMERADIOMAINGOTH = styled(RadioMain)`
  background: var(--radio);
  border: outset .4rem var(--radio-edge);
`;

const RadioInsert = styled.div`
  width: 16rem;
  height: 100%;
  background: darkgray;
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-left: .5rem;
`;

const THEMERADIOINSERTGOTH = styled(RadioInsert)`
  background: var(--radio-inset);
`

// lit in the screen's top-right corner, like a display segment
const CastButton = styled.button`
  position: absolute;
  top: .15rem;
  right: .15rem;
  width: 1.3rem;
  height: 1.3rem;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: .25rem;
  background: none;
  color: inherit;
  font-size: .8rem;
  cursor: pointer;

  &:hover, &:focus-visible {
    background: color-mix(in srgb, currentColor 15%, transparent);
  }

  &[data-cast="connecting"] {
    animation: sbc-cast-blink 1s steps(2, start) infinite;
  }
  @keyframes sbc-cast-blink {
    to { visibility: hidden; }
  }
  @media (prefers-reduced-motion: reduce) {
    &[data-cast="connecting"] { animation: none; opacity: .6; }
  }
`

const Screen = styled.div`
  padding: 0rem .5rem;
  width: 75%;
  height: 4rem;
  background: lightgreen;
  margin-bottom: 1rem;
  color: gray;
  display: flex;
  justify-content: center;
  align-items: center;
  font-family: var(--screen-font);
  font-size: .7rem;
  line-height: 1.25;
  text-align: center;
`;

// the words on the screen, cut off after a few lines, with pioneer's blinking block cursor
const ScreenText = styled.span`
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: var(--screen-lines, 4);
  overflow: hidden;
  overflow-wrap: anywhere;

  &::after {
    content: "█";
    margin-left: .4ch;
    animation: sbc-screen-blink 1.1s steps(1) infinite;
  }
  @keyframes sbc-screen-blink {
    50% { opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    &::after { animation: none; }
  }
`;

const THEMESCREENGOTH = styled(Screen)`
  position: relative;
  background: var(--screen);
  color: var(--screen-ink);
  /* room for the cast button in the corner */
  ${(p) => p.$castable && 'padding-right: 1.4rem;'}
`

const Insert = styled.div`
  width: 100%;
  height: 4rem;
  background: var(--slot);
  border-radius: .3rem;
  border-left: inset .5rem darkgray;
  border-bottom: inset .5rem darkgray;
  color: gray;
  display: flex;
  justify-content: center;
  align-items: center;
`;

const THEMEINSERTGOTH = styled(Insert)`
  border-left: inset .5rem var(--radio-edge);
  border-bottom: inset .5rem var(--radio-edge);
  color: var(--slot-ink);
`

const RadioButtons = styled.div`
  display: flex;
`;

const RadioBody = styled.div`
  order: 2;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  background: #545454;
  border-radius: 3.5rem 1rem 3.5rem 1rem;
  border: outset .3rem #2b2b2b;
  width: 21rem;
  align-self: flex-end;
  /* room for the volume knob on the right edge */
  margin-right: 1.5rem;
`;

const THEMEBODYGOTH = styled(RadioBody)`
  background: var(--radio);
  border: outset .3rem var(--radio-edge);
`

const Play = styled.button`
  z-index: 1;
  align-items: center;
  display: flex;
  justify-content: center;
  border-radius: 2rem .5rem .5rem .5rem;
  border-bottom: outset .3rem var(--btn-edge);
  border-right: outset .3rem var(--btn-edge);
  transform: skew(-30deg, 0deg);
  height: 2rem;
  width: 4rem;
`;


const PlayActive = styled(Play)`
  background-color: var(--play);
  color: var(--play-ink);
`;

const PlayInactive = styled(Play)`
  background-color: var(--btn);
  color: var(--btn-ink);
`;

const Pause = styled.button`
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: .5rem;
  border-bottom: outset .3rem var(--btn-edge);
  border-right: outset .3rem var(--btn-edge);
  transform: skew(-30deg, 0deg);
  height: 2rem;
  width: 4rem;
`;

const PauseActive = styled(Pause)`
  background-color: var(--pause);
  color: var(--pause-ink);
`;

const PauseInactive = styled(Pause)`
  background-color: var(--btn);
  color: var(--btn-ink);
`;

const Eject = styled.button`
  z-index: 1;  
  align-items: center;
  display: flex;
  justify-content: center;
  border-radius: .5rem;
  border-bottom: outset .3rem var(--btn-edge);
  border-right: outset .3rem var(--btn-edge);
  transform: skew(-30deg, 0deg);
  height: 2rem;
  width: 8rem;
`;

const EjectActive = styled(Eject)`
  background-color: var(--eject);
  color: var(--eject-ink);
`;

const EjectInactive = styled(Eject)`
  background-color: var(--btn);
  color: var(--btn-ink);
`;


export default Radio;
