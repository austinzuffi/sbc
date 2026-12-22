import { useEffect } from 'react';

// The song title and play / pause on the lock screen and on headphone buttons.
export default function useMediaSession({ loaded, title, station, on, play, pause, stop }) {
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    for (const [action, handler] of Object.entries({ play, pause, stop })) {
      try { navigator.mediaSession.setActionHandler(action, handler); } catch { /* this browser doesn't have that one */ }
    }
  }, [play, pause, stop]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !window.MediaMetadata) return;
    navigator.mediaSession.metadata = loaded ? new window.MediaMetadata({
      title,
      artist: station,
      album: 'Soft Boys Club Radio',
      artwork: [{ src: '/android-chrome-256x256.png?v=4', sizes: '256x256', type: 'image/png' }]
    }) : null;
    navigator.mediaSession.playbackState = !loaded ? 'none' : on ? 'playing' : 'paused';
  }, [loaded, title, station, on]);
}
