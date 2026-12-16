// Casting the radio to a Chromecast (or a speaker or TV with Cast built in).
//
// Uses Google's Cast SDK with Google's own Default Media Receiver: the radio hands the
// Chromecast the station's Icecast URL and the Chromecast fetches the stream itself, so the
// phone or laptop can sleep. Only Chrome (desktop and Android) can cast; elsewhere, or when
// no Cast device is on the network, the state stays 'unavailable' / 'none' and the cast
// button stays hidden.
//
// Our own receiver, softboys.club/cast/ (cast/receiver.js), shows what is on air and MilkDrop on a
// TV; pioneer casts to the same one. It is app RECEIVER_APP_ID (see below).
//
// With ?debug on (debugLog.js), everything the Chromecast reports is written to the debug log.

import { useSyncExternalStore } from 'react';
import { dlog } from './debugLog';

// softboys.club/cast/ is app 2D8265FB in the Cast SDK Developer Console (cast.google.com/publish).
// Until it is published there (RECEIVER_PUBLISHED) it only opens on the test devices (the
// Shield), so only a browser opened once with ?castreceiver uses it (?castreceiver=off undoes
// that); everyone else keeps Google's Default Media Receiver. Keep in step with pioneer's
// _theme/player.js.
export const RECEIVER_APP_ID = '2D8265FB';
const RECEIVER_PUBLISHED = false;
const ourReceiver = () => {
  try {
    const arg = new URLSearchParams(window.location.search).get('castreceiver');
    if (arg === 'off') localStorage.removeItem('sbc.castreceiver');
    else if (arg !== null) localStorage.setItem('sbc.castreceiver', '1');
    return RECEIVER_PUBLISHED || localStorage.getItem('sbc.castreceiver') === '1';
  } catch {
    return RECEIVER_PUBLISHED;
  }
};

const SDK = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';

// state: unavailable (no Cast support) | none (no devices found) | available | connecting | connected
// volume: the Chromecast's own volume (0..1) while connected, null when unknown
let snapshot = { state: 'unavailable', device: null, volume: null };
const listeners = new Set();
const set = (next) => {
  snapshot = { ...snapshot, ...next };
  listeners.forEach((l) => l());
};

let context = null;
let player = null;
let controller = null;
// told about the cast player: ({ state, reason, url, ours })
let onPlayer = null;
// the stream this page last asked the Chromecast to play
let ourUrl = null;
// set when this page ends the cast, so an end it didn't ask for can be told apart
let endingByUs = false;
// while a load is on its way, the speaker can still report the stream before it: not a takeover
let loading = 0;

const STATES = {
  NO_DEVICES_AVAILABLE: 'none',
  NOT_CONNECTED: 'available',
  CONNECTING: 'connecting',
  CONNECTED: 'connected'
};

const session = () => (context ? context.getCurrentSession() : null);

const deviceName = () => {
  const s = session();
  const device = s && s.getCastDevice();
  return device ? device.friendlyName : null;
};

// What the Chromecast is playing right now: { url, state, reason }, or null. Its media status is
// the most direct source; the RemotePlayer fills in when there's no media session object yet.
export const castMedia = () => {
  const s = session();
  if (!s) return null;
  const media = s.getMediaSession();
  const info = (media && media.media) || (player && player.mediaInfo) || null;
  const state = (media && media.playerState) || (player && player.playerState) || null;
  if (!state) return null;
  return { url: info ? info.contentId : null, state, reason: media ? media.idleReason || null : null };
};

// Tells the radio when the player's state changes (several updates can arrive for one change).
let lastReport = '';
let watchedMedia = null;
const reportPlayer = () => {
  if (!context) return;
  watchMedia();
  const now = castMedia();
  if (!now) return;
  const ours = !!now.url && now.url === ourUrl;
  if (!ours && now.url && loading) return;
  const key = `${now.state}:${now.reason}:${now.url}`;
  if (key === lastReport) return;
  lastReport = key;
  dlog('cast player', { ...now, ours });
  if (onPlayer) onPlayer({ ...now, ours });
};
// listen to the current stream's own status updates too, including one another sender loaded
function watchMedia() {
  const s = session();
  const media = s && s.getMediaSession();
  if (media && media !== watchedMedia && media.addUpdateListener) {
    watchedMedia = media;
    media.addUpdateListener(reportPlayer);
  }
}

const init = () => {
  const { framework } = window.cast;
  context = framework.CastContext.getInstance();
  context.setOptions({
    receiverApplicationId: ourReceiver() ? RECEIVER_APP_ID : window.chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
    // Reloading the tab that started a cast picks it back up; other tabs leave it alone, so two
    // softboys.club tabs never end up fighting over one speaker.
    autoJoinPolicy: window.chrome.cast.AutoJoinPolicy.TAB_AND_ORIGIN_SCOPED
  });
  context.addEventListener(framework.CastContextEventType.CAST_STATE_CHANGED, (e) => {
    if (e.castState === 'CONNECTED') endingByUs = false;
    dlog('cast state', { state: e.castState, device: deviceName() });
    set({ state: STATES[e.castState] || 'none', device: deviceName() });
  });
  context.addEventListener(framework.CastContextEventType.SESSION_STATE_CHANGED, (e) => {
    dlog('cast session', { state: e.sessionState, error: e.errorCode || null, byUs: endingByUs });
  });
  player = new framework.RemotePlayer();
  controller = new framework.RemotePlayerController(player);
  const E = framework.RemotePlayerEventType;
  controller.addEventListener(E.PLAYER_STATE_CHANGED, reportPlayer);
  if (E.MEDIA_INFO_CHANGED) controller.addEventListener(E.MEDIA_INFO_CHANGED, reportPlayer);
  // the Chromecast's volume, however it's changed (the knob, the phone's buttons, Google Home)
  const reportVolume = () => set({ volume: player.isConnected && typeof player.volumeLevel === 'number' ? player.volumeLevel : null });
  controller.addEventListener(E.VOLUME_LEVEL_CHANGED, reportVolume);
  controller.addEventListener(E.IS_CONNECTED_CHANGED, reportVolume);
  set({ state: STATES[context.getCastState()] || 'none', device: deviceName() });
  dlog('cast ready', { state: context.getCastState() });
};

// Loads the SDK once. It decides for itself whether the browser can cast.
let started = false;
export const startCast = () => {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.__onGCastApiAvailable = (ok) => {
    dlog('cast sdk', { available: ok });
    if (ok) {
      try {
        init();
      } catch (error) {
        dlog('cast init failed', String(error));
        console.error(error);
      }
    }
  };
  const script = document.createElement('script');
  script.src = SDK;
  script.async = true;
  document.head.appendChild(script);
};

const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useCast = () => useSyncExternalStore(subscribe, () => snapshot);

export const setCastPlayerListener = (fn) => {
  onPlayer = fn;
  lastReport = '';
};

// did this page end the last cast (Stop casting), rather than something else ending it?
export const castEndedByUs = () => endingByUs;

// opens Chrome's device picker; a cancel is not an error
export const requestCast = () => {
  if (!context) return;
  dlog('cast picker');
  context.requestSession().catch((error) => dlog('cast picker closed', String(error)));
};

export const endCast = () => {
  if (!context) return;
  endingByUs = true;
  dlog('cast stop casting');
  context.endCurrentSession(true);
};

// Starts a station on the Chromecast. Resolves once it has the stream, rejects if it can't.
export const castLoad = ({ url, station }) => {
  const s = session();
  if (!s) return Promise.reject(new Error('not casting'));
  const { media, Image } = window.chrome.cast;
  const info = new media.MediaInfo(url, 'audio/mpeg');
  info.streamType = media.StreamType.LIVE;
  const meta = new media.MusicTrackMediaMetadata();
  // The Default Media Receiver can't change the title of a stream that's playing, so it shows
  // the station (which stays right) rather than the song at the moment of casting.
  meta.title = station || 'Soft Boys Club Radio';
  meta.artist = 'Soft Boys Club Radio';
  meta.images = [new Image(`${window.location.origin}/android-chrome-256x256.png`)];
  info.metadata = meta;
  const request = new media.LoadRequest(info);
  request.customData = { kind: 'radio' };   // for our receiver (cast/receiver.js)
  request.autoplay = true;
  ourUrl = url;
  lastReport = '';
  dlog('cast load', { url });
  loading += 1;
  const done = () => { loading = Math.max(0, loading - 1); };
  return s.loadMedia(request).then((error) => {
    done();
    // older SDKs resolve with an error code instead of rejecting
    if (error) throw new Error(String(error));
    dlog('cast load ok', { url });
    reportPlayer();
  }, (error) => {
    done();
    throw error;
  }).catch((error) => {
    dlog('cast load failed', { url, error: String(error && (error.code || error.message || error)) });
    throw error;
  });
};

// The radio took over a stream that was already playing (a reload of the tab that cast it).
export const castAdopt = (url) => {
  ourUrl = url;
  lastReport = '';
  dlog('cast adopt', { url });
  reportPlayer();
};

export const castVolume = (level) => {
  const s = session();
  if (s) Promise.resolve(s.setVolume(level)).catch(() => {});
};

// Stops the stream on the Chromecast but stays connected to it.
export const castStop = () => {
  if (controller && player && player.playerState && player.playerState !== 'IDLE') {
    dlog('cast stop');
    controller.stop();
  }
};
