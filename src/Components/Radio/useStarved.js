import { useEffect, useState } from 'react';

// Has the sound run dry in the middle of a song? The radio stays on 'playing' for a while then
// (useStream waits 12 seconds before it calls the station lost). This only watches the player, for
// the cartoon on the tape: it never touches the sound.
export default function useStarved(audioRef) {
  const [starved, setStarved] = useState(false);
  useEffect(() => {
    const audio = audioRef.current;
    const dry = () => setStarved(true);
    const fine = () => setStarved(false);
    const FINE = ['playing', 'pause', 'emptied'];
    audio.addEventListener('waiting', dry);
    FINE.forEach((e) => audio.addEventListener(e, fine));
    return () => {
      audio.removeEventListener('waiting', dry);
      FINE.forEach((e) => audio.removeEventListener(e, fine));
    };
  }, [audioRef]);
  return starved;
}
