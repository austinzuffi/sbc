import { useEffect, useRef, useState } from 'react';

// The Next button asks nginx on Whatbox to skip the song playing on the station, for everyone
// (see radio/autodj.sh in softboys-club). Live DJs and video can't be skipped.
const NEXT_URL = import.meta.env.REACT_APP_NEXT_URL || 'https://nginx.softboys.club';
const COOLDOWN = 15000;  // the auto DJ ignores a press in a song's first 15 seconds anyway

// Stations the auto DJ plays: they can be skipped, and grabbed from (useGrab).
export const isAutoDj = (track) =>
  !!track && track.kind !== 'video' && track.id !== '/live' && /^\/[a-z0-9]{1,24}$/.test(track.id);

// onSkipped: the new song is on.
export default function useSkip(track, nowPlaying, { say, onSkipped }) {
  const url = track ? track.url : null;
  const urlRef = useRef(url);
  urlRef.current = url;
  const [waiting, setWaiting] = useState(false);
  const cooldown = useRef(null);
  // after a press: the song it was meant to skip, until the station list shows a new one
  const from = useRef(null);
  const poll = useRef(null);
  const end = () => { from.current = null; clearInterval(poll.current); };
  const reset = () => { end(); clearTimeout(cooldown.current); setWaiting(false); };
  useEffect(() => reset, [url]);

  const done = () => { end(); onSkipped(); };
  useEffect(() => {
    if (from.current !== null && nowPlaying !== from.current) done();
  }, [nowPlaying]);

  const skippable = isAutoDj(track);
  const next = async () => {
    if (!skippable || waiting) return;
    setWaiting(true);
    clearTimeout(cooldown.current);
    cooldown.current = setTimeout(() => setWaiting(false), COOLDOWN);
    say('Skipping...', 2500);
    try {
      const res = await fetch(`${NEXT_URL}/next${track.id}`, { method: 'PUT', body: '' });
      if (urlRef.current !== url) return;
      if (res.status === 404) { say("This station can't skip."); return; }
      if (!res.ok) throw new Error(String(res.status));
      // ask for the station list every second until the title changes (the auto DJ takes a
      // moment to let the old song go); after 10 seconds carry on anyway
      from.current = nowPlaying;
      let tries = 0;
      clearInterval(poll.current);
      poll.current = setInterval(() => {
        if (++tries > 10) { done(); return; }
        window.dispatchEvent(new Event('sbc:stations'));
      }, 1000);
    } catch {
      if (urlRef.current !== url) return;
      say("Couldn't skip. Try again?");
      setWaiting(false);
    }
  };
  return { skippable, waiting, next };
}
