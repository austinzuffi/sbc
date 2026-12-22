import { useCallback, useEffect, useRef, useState } from 'react';
import { startCast, useCast, castLoad, castStop, setCastPlayerListener, castMedia, castAdopt, castEndedByUs } from '../../cast';
import { dlog } from '../../debugLog';

// The radio's stream: opening it, keeping it, and moving it between the page and a Chromecast.
//
// phase: idle (stopped) -> connecting -> playing, and reconnecting whenever the stream is lost

// Casting gives up rather than spin forever: no sound on the speaker after this long, or this
// many failed tries in a row, and the radio stops and says so.
const CAST_TIMEOUT = 15000;
const CAST_TRIES = 4;
// the speaker's player states that mean a stream is on it
const STREAM_ON = ['PLAYING', 'BUFFERING', 'PAUSED'];

export default function useStream(audioRef, { tracks, activeTrack, setActiveTrack, say }) {
  const wantPlay = useRef(false);
  const timers = useRef({ retry: null, stall: null, attempts: 0 });
  const [phase, setPhase] = useState('idle');

  // Casting: while connected to a Chromecast the stream plays there instead of in the page,
  // and play / pause / eject / the volume knob work the Chromecast (see cast.js).
  const cast = useCast();
  const casting = cast.state === 'connected';
  const castingRef = useRef(casting);
  castingRef.current = casting;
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

  useEffect(() => { dlog('radio phase', { phase, casting, url }); }, [phase]);

  // the song was skipped: reconnect so the new one plays now, not after the buffer of the old one
  const refresh = () => { if (wantPlay.current) connect(); };

  return { phase, cast, casting, play, pause, stop, refresh };
}
