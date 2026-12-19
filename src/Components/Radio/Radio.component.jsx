import React, { useCallback, useEffect, useState, useRef } from 'react';

// components
import Cassette from '../Cassette/Cassette.component';
import VolumeKnob from './VolumeKnob.component';
import AnsiLcd from './AnsiLcd.component';
import { useAnsi } from '../../useAnsi';
import useGrab from './useGrab';
import { registerRadioAudio } from '../../radioAudio';
import { startCast, useCast, requestCast, endCast, castLoad, castStop, castVolume, setCastPlayerListener, castMedia, castAdopt, castEndedByUs } from '../../cast';
import { dlog } from '../../debugLog';

// libraries
import styled from 'styled-components';
import { motion } from "framer-motion";
import { GiPlayButton, GiPauseButton, GiNextButton } from 'react-icons/gi';
import { MdEject, MdCast, MdCastConnected, MdAirplay } from 'react-icons/md';

// The Next button asks nginx on Whatbox to skip the song playing on the station, for everyone
// (see radio/autodj.sh in softboys-club). Live DJs and video can't be skipped.
const NEXT_URL = import.meta.env.REACT_APP_NEXT_URL || 'https://nginx.softboys.club';
const NEXT_COOLDOWN = 15000;  // the auto DJ ignores a press in a song's first 15 seconds anyway
const canSkip = (track) => !!track && track.kind !== 'video' && track.id !== '/live' && /^\/[a-z0-9]{1,24}$/.test(track.id);

// Casting gives up rather than spin forever: no sound on the speaker after this long, or this
// many failed tries in a row, and the radio stops and says so.
const CAST_TIMEOUT = 15000;
const CAST_TRIES = 4;
// the speaker's player states that mean a stream is on it
const STREAM_ON = ['PLAYING', 'BUFFERING', 'PAUSED'];

// The plus on the screen (like Spotify's add button) looks the song up on Spotify. Things in
// square brackets ("[FLAC]", "[013 DJ]") and a file extension (a song shown by its file name)
// are left out of the search.
const spotifyQuery = (title) => (title || '')
  .replace(/\[[^\]]*\]/g, ' ')
  .replace(/\.(flac|mp3|m4a|ogg|opus|wav|aac)$/i, '')
  .replace(/\s+/g, ' ')
  .trim();
const spotifySearch = (title) => {
  const q = spotifyQuery(title);
  return q ? `https://open.spotify.com/search/${encodeURIComponent(q)}` : null;
};

// The app first, where there is one: a spotify: link opens the Spotify app (desktop, Android).
// If the page keeps focus for a moment, no app took it: open the web search in a new tab, as
// before. The radio's tab never navigates, so the music keeps playing. iPhones keep the plain
// link: Safari shows an error page for an app link with no app, and Spotify's web page offers
// its own "open in app".
const IOS = typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const openSpotify = (e, title, webUrl) => {
  if (IOS) return;                       // the link does it
  e.preventDefault();
  let left = false;
  const gone = () => { left = true; };
  const seen = () => { if (document.hidden) left = true; };
  window.addEventListener('blur', gone);
  document.addEventListener('visibilitychange', seen);
  window.location.href = `spotify:search:${encodeURIComponent(spotifyQuery(title))}`;
  setTimeout(() => {
    window.removeEventListener('blur', gone);
    document.removeEventListener('visibilitychange', seen);
    if (!left) window.open(webUrl, '_blank', 'noopener');
  }, 1500);
};

// Spotify's add button: a thin ring with a round-ended plus, in the screen's ink
const PlusIcon = () => (
  <svg width="1.05em" height="1.05em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10" />
    <path d="M12 7.5v9M7.5 12h9" />
  </svg>
);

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
const Radio = ({tracks, activeTrack, nothingOnAir, offAir, setActiveTrack, onPlayingChange}) => {
  const audioRef = useRef(null);
  const wantPlay = useRef(false);
  const timers = useRef({ retry: null, stall: null, attempts: 0 });
  const [phase, setPhase] = useState('idle');
  const [volume, setVolume] = useState(savedVolume);

  // a short note on the screen in place of the usual text (skipping, a cast problem)
  const [notice, setNotice] = useState(null);
  const noticeTimer = useRef(null);
  const say = useCallback((text, ms = 3000) => {
    clearTimeout(noticeTimer.current);
    setNotice(text);
    dlog('radio says', text);
    noticeTimer.current = setTimeout(() => setNotice(null), ms);
  }, []);
  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  // Casting: while connected to a Chromecast the stream plays there instead of in the page,
  // and play / pause / eject / the volume knob work the Chromecast (see cast.js).
  const cast = useCast();
  const ansi = useAnsi();
  const casting = cast.state === 'connected';
  const castingRef = useRef(casting);
  castingRef.current = casting;
  // AirPlay (Safari only: iPhone, iPad, Mac): Safari says when an AirPlay device is on the
  // network, and shows its own picker. The page's <audio> plays there as it is: play / pause /
  // the knob keep working the page's player.
  const [airplay, setAirplay] = useState({ available: false, on: false });
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !window.WebKitPlaybackTargetAvailabilityEvent) return undefined;
    const onAvailable = (e) => setAirplay((a) => ({ ...a, available: e.availability === 'available' }));
    const onTarget = () => setAirplay((a) => ({ ...a, on: !!el.webkitCurrentPlaybackTargetIsWireless }));
    el.addEventListener('webkitplaybacktargetavailabilitychanged', onAvailable);
    el.addEventListener('webkitcurrentplaybacktargetiswirelesschanged', onTarget);
    return () => {
      el.removeEventListener('webkitplaybacktargetavailabilitychanged', onAvailable);
      el.removeEventListener('webkitcurrentplaybacktargetiswirelesschanged', onTarget);
    };
  }, []);
  const reconnectRef = useRef(() => {});
  const castTimeoutRef = useRef(() => {});
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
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
      // no sound on the speaker in time counts as a failure (see castTimeout)
      timers.current.stall = setTimeout(() => castTimeoutRef.current(), CAST_TIMEOUT);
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
    // the speaker keeps failing: stop and say so, rather than retry forever
    if (castingRef.current && timers.current.attempts >= CAST_TRIES - 1) {
      wantPlay.current = false;
      setPhase('idle');
      say("Couldn't play this on the speaker. Press Play to try again.", 6000);
      return;
    }
    setPhase('reconnecting');
    const delay = Math.min(15000, 1000 * 2 ** timers.current.attempts);
    timers.current.attempts += 1;
    timers.current.retry = setTimeout(connect, delay);
  }, [connect, say]);
  reconnectRef.current = reconnect;
  castTimeoutRef.current = () => {
    if (!castingRef.current || !wantPlay.current) return;
    wantPlay.current = false;
    clearTimers();
    setPhase('idle');
    say("The speaker isn't responding. Press Play to try again.", 6000);
  };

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
  // (Not when the swap is the radio taking up what the speaker already plays: see adopt.)
  const adopting = useRef(null);
  const stop = useCallback(() => {
    wantPlay.current = false;
    clearTimers();
    if (castingRef.current && !adopting.current) castStop();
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

  // Take up a stream the speaker is already playing (after reloading the tab that cast it, or
  // joining a cast another tab of ours started): its tape goes in the radio, shown as it is.
  const pendingAdopt = useRef(null);
  const showRemote = (remote) => {
    castAdopt(remote.url);
    clearTimers();
    timers.current.attempts = 0;
    wantPlay.current = remote.state !== 'PAUSED';
    setPhase(remote.state === 'PLAYING' ? 'playing' : remote.state === 'BUFFERING' ? 'connecting' : 'idle');
  };
  const adopt = (remote) => {
    const list = tracksRef.current;
    if (!list) { pendingAdopt.current = remote; return; }   // stations not loaded yet
    pendingAdopt.current = null;
    const track = list.find((t) => t.url === remote.url);
    if (!track) return;                                      // not one of ours
    dlog('radio adopts', { url: remote.url, state: remote.state });
    if (track.url === urlRef.current) { showRemote(remote); return; }
    adopting.current = remote;
    setActiveTrack(track);
  };
  useEffect(() => {
    const a = adopting.current;
    if (a && a.url === url) { adopting.current = null; showRemote(a); }
  }, [url]);
  useEffect(() => {
    if (tracks && pendingAdopt.current && castingRef.current) adopt(pendingAdopt.current);
  }, [tracks]);

  // Someone else's stream came on the speaker while the radio was playing on it.
  const takeover = () => {
    wantPlay.current = false;
    clearTimers();
    setPhase('idle');
    say('Speaker taken over.', 5000);
  };

  // Connecting to a Chromecast moves the sound there: the page's stream is dropped and the tape
  // you were playing starts on the speaker. If you weren't playing and the speaker already plays
  // one of our stations, the radio takes that up instead. Disconnecting leaves the radio
  // stopped, not blaring locally, with a note if the cast ended without Stop casting here.
  const wasCasting = useRef(casting);
  const joinedAt = useRef(0);
  useEffect(() => {
    if (wasCasting.current === casting) return;
    wasCasting.current = casting;
    clearTimers();
    if (casting) {
      const wasPlaying = wantPlay.current && !!urlRef.current;
      const audio = audioRef.current;
      if (audio && audio.getAttribute('src')) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      joinedAt.current = wasPlaying ? 0 : Date.now();
      const remote = castMedia();
      dlog('radio cast connected', { wasPlaying, tape: urlRef.current, remote });
      if (wasPlaying) play();
      else if (remote && remote.url && STREAM_ON.includes(remote.state)) adopt(remote);
      else if (urlRef.current) play();
      else setPhase('idle');
    } else {
      const unexpected = wantPlay.current && !castEndedByUs();
      dlog('radio cast disconnected', { unexpected });
      wantPlay.current = false;
      setPhase('idle');
      if (unexpected) say('The cast ended.', 5000);
    }
  }, [casting, play]);

  // The Chromecast's own player: it decides when the radio is playing while casting.
  useEffect(() => {
    if (!casting) return undefined;
    setCastPlayerListener(({ state, reason: idleReason, url: remoteUrl, ours }) => {
      // a stream this page didn't start
      if (remoteUrl && !ours) {
        if (!STREAM_ON.includes(state)) return;
        if (wantPlay.current) takeover();
        // just joined a speaker already playing (its status can arrive a moment after connecting)
        else if (Date.now() - joinedAt.current < 8000) adopt({ url: remoteUrl, state });
        return;
      }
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

  // Next: skip the song on the station. A short note shows on the screen, and if the radio is
  // playing it reconnects so you hear the new song now rather than after your buffer runs out.
  const [nextWait, setNextWait] = useState(false);
  // After a press: the song it was meant to skip, until the station list shows a new one
  const skipFrom = useRef(null);
  const skipPoll = useRef(null);
  const endSkip = () => { skipFrom.current = null; clearInterval(skipPoll.current); };
  useEffect(() => { setNotice(null); setNextWait(false); endSkip(); }, [url]);
  useEffect(() => endSkip, []);
  // the new song is on: reconnect so it plays now, not after the buffer of the old one
  const skipped = () => {
    endSkip();
    if (wantPlay.current) connect();
  };
  useEffect(() => {
    if (skipFrom.current !== null && nowPlaying !== skipFrom.current) skipped();
  }, [nowPlaying]);
  const skippable = canSkip(activeTrack);
  // Grab (admins only, useGrab.js): hold the song title on the screen to put its album on pioneer
  const grabber = useGrab(activeTrack, say);
  const next = async () => {
    if (!skippable || nextWait) return;
    const id = activeTrack.id;
    setNextWait(true);
    setTimeout(() => setNextWait(false), NEXT_COOLDOWN);
    say('Skipping...', 2500);
    try {
      const res = await fetch(`${NEXT_URL}/next${id}`, { method: 'PUT', body: '' });
      if (urlRef.current !== activeTrack.url) return;
      if (res.status === 404) { say("This station can't skip."); return; }
      if (!res.ok) throw new Error(String(res.status));
      // ask for the station list every second until the title changes (the auto DJ takes a
      // moment to let the old song go); after 10 seconds reconnect anyway
      skipFrom.current = nowPlaying;
      let tries = 0;
      clearInterval(skipPoll.current);
      skipPoll.current = setInterval(() => {
        if (++tries > 10) { skipped(); return; }
        window.dispatchEvent(new Event('sbc:stations'));
      }, 1000);
    } catch {
      say("Couldn't skip. Try again?");
      setNextWait(false);
    }
  };

  const on = phase !== 'idle';
  useEffect(() => {
    onPlayingChange(on);
  }, [on, onPlayingChange]);
  useEffect(() => { dlog('radio phase', { phase, casting, url }); }, [phase]);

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
      // a note on the screen (Grabbing..., On pioneer: ...) shows on the lock screen too, so a
      // grab from the lock screen's ⏮ says how it went without unlocking
      title: notice || nowPlaying,
      artist: station,
      album: 'Soft Boys Club Radio',
      artwork: [{ src: '/android-chrome-256x256.png?v=4', sizes: '256x256', type: 'image/png' }]
    }) : null;
    navigator.mediaSession.playbackState = !activeTrack ? 'none' : on ? 'playing' : 'paused';
  }, [activeTrack === null, nowPlaying, notice, station, on]);

  const speaker = cast.device || 'the speaker';
  // shown once Chrome has found a Cast device on the network
  const castable = ['available', 'connecting', 'connected'].includes(cast.state);
  // or, in Safari, once it has found an AirPlay device (same corner; never both at once)
  const airplayable = !castable && (airplay.available || airplay.on);
  // the song on air, when the station says what it is
  const likeUrl = activeTrack ? spotifySearch(activeTrack.title) : null;

  // The TV/VCR's tape keys (TV.component) are a remote: ▶ play, ❚❚ pause, ▶▶ next, and ◀◀
  // rewind. Live radio can't rewind, so ◀◀ keeps the song instead: admins grab its album onto
  // pioneer (like the lock screen's ⏮), everyone else finds it on Spotify (like the + on the screen).
  const remoteRef = useRef(null);
  remoteRef.current = {
    play, pause, next,
    rewind: () => {
      if (grabber.grabbable) return grabber.grab();
      if (!likeUrl) { say(activeTrack ? 'No song title to look up yet.' : 'Load a tape first!', 3000); return; }
      dlog('like', { song: activeTrack.title, url: likeUrl, from: 'tv' });
      if (IOS) window.open(likeUrl, '_blank', 'noopener');
      else openSpotify({ preventDefault: () => {} }, activeTrack.title, likeUrl);
    },
  };
  useEffect(() => {
    const onRemote = (e) => remoteRef.current[e.detail]?.();
    window.addEventListener('sbc:remote', onRemote);
    return () => window.removeEventListener('sbc:remote', onRemote);
  }, []);
  const screen = notice || (!activeTrack
    ? (nothingOnAir ? 'Nothing on air right now' : 'Please load a tape!')
    : {
        idle: 'Press Play?',
        connecting: 'Tuning in...',
        playing: nowPlaying,
        reconnecting: offAir ? 'This station went off air. Waiting for it...' : 'Lost the signal. Retrying...'
      }[phase]);

  const PlayButton = activeTrack ? PlayActive : PlayInactive;
  const PauseButton = activeTrack ? PauseActive : PauseInactive;
  const EjectButton = activeTrack ? EjectActive : EjectInactive;
  const NextButton = skippable && !nextWait ? NextActive : NextInactive;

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
        <motion.div whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}>
          <NextButton
            className="sbc-btn sbc-next"
            type="button"
            aria-label="Next song (skips it for everyone listening)"
            title={!skippable ? (activeTrack ? "This station can't skip" : 'Next song') : nextWait ? 'Just skipped, give it a moment' : 'Next song, for everyone listening'}
            disabled={!skippable || nextWait}
            onClick={next}
          >
            <GiNextButton size='1.8em' />
          </NextButton>
        </motion.div>
      </RadioButtons>
      <VolumeKnob value={knob} onChange={changeVolume} label={casting ? 'Speaker volume' : 'Volume'} />
      <THEMERADIOMAINGOTH id="radio-insert" className="sbc-deck">
        <THEMERADIOINSERTGOTH id="insert-here" className="sbc-deck-inset">
          <THEMESCREENGOTH className="sbc-screen" $castable={castable || airplayable} $likeable={!!likeUrl}>
            {likeUrl && (
              <LikeLink
                as="a"
                className="sbc-like"
                href={likeUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Find ${activeTrack.title} on Spotify`}
                title={`Find on Spotify: ${activeTrack.title}`}
                onClick={(e) => { dlog('like', { song: activeTrack.title, url: likeUrl }); openSpotify(e, activeTrack.title, likeUrl); }}
              >
                <PlusIcon />
              </LikeLink>
            )}
            {ansi ? (
              <AnsiLcd
                text={screen}
                station={activeTrack?.station}
                trackId={activeTrack?.id}
                phase={phase}
                eq={phase !== 'playing' ? 'off' : casting ? 'cast' : 'live'}
                likeable={!!likeUrl}
                castable={castable || airplayable}
                hold={grabber.hold}
              />
            ) : (
              <ScreenText role="status" data-grab={grabber.busy ? 'busy' : undefined} {...grabber.hold}>{screen}</ScreenText>
            )}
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
            {airplayable && (
              <CastButton
                className="sbc-cast sbc-airplay"
                type="button"
                data-cast={airplay.on ? 'connected' : 'available'}
                aria-label={airplay.on ? 'Playing on AirPlay. Choose where to play' : 'AirPlay to a speaker or receiver'}
                title={airplay.on ? 'Playing on AirPlay' : 'AirPlay'}
                onClick={() => {
                  dlog('airplay picker', { on: airplay.on });
                  audioRef.current?.webkitShowPlaybackTargetPicker?.();
                }}
              >
                <MdAirplay size="1.1em" />
              </CastButton>
            )}
          </THEMESCREENGOTH>
          {activeTrack ? <Cassette track={activeTrack} reduced={true} eq={phase !== 'playing' ? 'off' : casting ? 'cast' : 'live'} /> : <THEMEINSERTGOTH className="sbc-slot">------------------------------------</THEMEINSERTGOTH>}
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

// the plus: the same lit segment, in the top-left corner (a link, rendered as <a>)
const LikeLink = styled(CastButton)`
  right: auto;
  left: .15rem;
  text-decoration: none;
`;

// the words on the screen, cut off after a few lines
const ScreenText = styled.span`
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: var(--screen-lines, 4);
  overflow: hidden;
  overflow-wrap: anywhere;
`;

const THEMESCREENGOTH = styled(Screen)`
  position: relative;
  background: var(--screen);
  color: var(--screen-ink);
  /* room for the cast button and the plus in the corners */
  ${(p) => p.$castable && 'padding-right: 1.4rem;'}
  ${(p) => p.$likeable && 'padding-left: 1.4rem;'}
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
  width: 5rem;
`;

const EjectActive = styled(Eject)`
  background-color: var(--eject);
  color: var(--eject-ink);
`;

const EjectInactive = styled(Eject)`
  background-color: var(--btn);
  color: var(--btn-ink);
`;

const NextActive = styled(Pause)`
  background-color: var(--next);
  color: var(--next-ink);
`;

const NextInactive = styled(Pause)`
  background-color: var(--btn);
  color: var(--btn-ink);
  &:disabled { cursor: default; }
`;


export default Radio;
