// Casting the radio to a Chromecast (or a speaker or TV with Cast built in).
//
// Uses Google's Cast SDK with Google's own Default Media Receiver: the radio hands the
// Chromecast the station's Icecast URL and the Chromecast fetches the stream itself, so the
// phone or laptop can sleep. Only Chrome (desktop and Android) can cast; elsewhere, or when
// no Cast device is on the network, the state stays 'unavailable' / 'none' and the cast
// button stays hidden.
//
// Phase 2 (not built yet) would swap in a receiver of our own that also runs the MilkDrop
// visualizer on a TV; on this side that only changes receiverApplicationId in init().

import { useSyncExternalStore } from 'react';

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
// told about the cast player's state: (playerState, idleReason)
let onPlayer = null;

const STATES = {
  NO_DEVICES_AVAILABLE: 'none',
  NOT_CONNECTED: 'available',
  CONNECTING: 'connecting',
  CONNECTED: 'connected'
};

const deviceName = () => {
  const session = context && context.getCurrentSession();
  const device = session && session.getCastDevice();
  return device ? device.friendlyName : null;
};

// The Chromecast's player state, from its media status (the most direct source) or the
// RemotePlayer. Told to the radio only when it changes, as several updates can arrive for one.
let lastReport = '';
let watchedMedia = null;
const reportPlayer = () => {
  if (!onPlayer || !context) return;
  const session = context.getCurrentSession();
  const media = session && session.getMediaSession();
  const state = (media && media.playerState) || (player && player.playerState) || null;
  const reason = media ? media.idleReason || null : null;
  const key = `${state}:${reason}`;
  if (!state || key === lastReport) return;
  lastReport = key;
  onPlayer(state, reason);
};
// listen to a newly loaded stream's status updates directly
const watchMedia = () => {
  const session = context && context.getCurrentSession();
  const media = session && session.getMediaSession();
  if (media && media !== watchedMedia && media.addUpdateListener) {
    watchedMedia = media;
    media.addUpdateListener(reportPlayer);
  }
  reportPlayer();
};

const init = () => {
  const { framework } = window.cast;
  context = framework.CastContext.getInstance();
  context.setOptions({
    receiverApplicationId: window.chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
    // a reload of the page picks the cast back up
    autoJoinPolicy: window.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED
  });
  context.addEventListener(framework.CastContextEventType.CAST_STATE_CHANGED, (e) => {
    set({ state: STATES[e.castState] || 'none', device: deviceName() });
  });
  player = new framework.RemotePlayer();
  controller = new framework.RemotePlayerController(player);
  controller.addEventListener(framework.RemotePlayerEventType.PLAYER_STATE_CHANGED, reportPlayer);
  // the Chromecast's volume, however it's changed (the knob, the phone's buttons, Google Home)
  const reportVolume = () => set({ volume: player.isConnected && typeof player.volumeLevel === 'number' ? player.volumeLevel : null });
  controller.addEventListener(framework.RemotePlayerEventType.VOLUME_LEVEL_CHANGED, reportVolume);
  controller.addEventListener(framework.RemotePlayerEventType.IS_CONNECTED_CHANGED, reportVolume);
  set({ state: STATES[context.getCastState()] || 'none', device: deviceName() });
};

// Loads the SDK once. It decides for itself whether the browser can cast.
let started = false;
export const startCast = () => {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.__onGCastApiAvailable = (ok) => {
    if (ok) {
      try {
        init();
      } catch (error) {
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

// opens Chrome's device picker; a cancel is not an error
export const requestCast = () => {
  if (!context) return;
  context.requestSession().catch(() => {});
};

export const endCast = () => {
  if (context) context.endCurrentSession(true);
};

// Starts a station on the Chromecast. Resolves once it has the stream, rejects if it can't.
export const castLoad = ({ url, station }) => {
  const session = context && context.getCurrentSession();
  if (!session) return Promise.reject(new Error('not casting'));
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
  request.autoplay = true;
  lastReport = '';
  return session.loadMedia(request).then((error) => {
    // older SDKs resolve with an error code instead of rejecting
    if (error) throw new Error(String(error));
    watchMedia();
  });
};

export const castVolume = (level) => {
  const session = context && context.getCurrentSession();
  if (session) Promise.resolve(session.setVolume(level)).catch(() => {});
};

// Stops the stream on the Chromecast but stays connected to it.
export const castStop = () => {
  if (controller && player && player.playerState && player.playerState !== 'IDLE') controller.stop();
};
