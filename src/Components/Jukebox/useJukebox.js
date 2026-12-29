import { useCallback, useEffect, useState } from 'react';
import { fetchState } from '../../jukebox';

// What the jukebox is playing and who's in line, asked again every few seconds while something on the
// page shows it (on) and the page is in view. state: undefined until it answers, null when it's off.
export default function useJukebox(on, every = 5000) {
  const [state, setState] = useState(undefined);
  const [asks, setAsks] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    let alive = true, timer;
    const ask = async () => {
      clearTimeout(timer);
      if (document.hidden) return;
      try {
        const next = await fetchState();
        if (alive) setState((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      } catch {
        // no answer: keep what we had, and only call it off if there was never one
        if (alive) setState((prev) => prev ?? null);
      }
      if (alive) timer = setTimeout(ask, every);
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => { alive = false; clearTimeout(timer); document.removeEventListener('visibilitychange', ask); };
  }, [on, every, asks]);
  // after a pick: the station takes a moment to put it in line
  const askSoon = useCallback(() => { setTimeout(() => setAsks((n) => n + 1), 900); }, []);
  return { state, askSoon };
}
