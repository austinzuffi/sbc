import { useCallback, useEffect, useRef, useState } from 'react';
import { castVolume } from '../../cast';

const VOLUME_KEY = 'sbc.volume';
const savedVolume = () => {
  try {
    const v = parseFloat(localStorage.getItem(VOLUME_KEY));
    return v >= 0 && v <= 1 ? v : 1;
  } catch {
    return 1;
  }
};

// The knob: the page's own volume (remembered), or the Chromecast's while casting. Turning it
// while casting sends the new level a few times a second at most; until the Chromecast
// confirms, the knob shows where it was turned to.
export default function useVolume(audioRef, casting, speakerVolume) {
  const [volume, setVolume] = useState(savedVolume);
  const [castTurn, setCastTurn] = useState(null);
  useEffect(() => { setCastTurn(null); }, [speakerVolume, casting]);

  const sending = useRef({ last: 0, timer: null });
  const change = useCallback((v) => {
    if (!casting) { setVolume(v); return; }
    setCastTurn(v);
    const t = sending.current;
    clearTimeout(t.timer);
    const send = () => { t.last = Date.now(); castVolume(v); };
    const wait = 150 - (Date.now() - t.last);
    if (wait <= 0) send();
    else t.timer = setTimeout(send, wait);
  }, [casting]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
    try {
      localStorage.setItem(VOLUME_KEY, String(volume));
    } catch {
      // private browsing: the volume just isn't remembered
    }
  }, [audioRef, volume]);

  return [casting ? (castTurn ?? speakerVolume ?? volume) : volume, change];
}
