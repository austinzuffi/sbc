import { useEffect, useState } from 'react';

// The time where the viewer is, in 24 hours: the browser knows its time zone. "21:07"
export const timeOf = (date) => [date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');

// The time now, kept right: it changes when the minute does, and catches up at once when the
// page comes back from the background, where timers sleep.
export default function useClock() {
  const [time, setTime] = useState(() => timeOf(new Date()));
  useEffect(() => {
    let timer;
    const tick = () => {
      clearTimeout(timer);
      setTime(timeOf(new Date()));
      timer = setTimeout(tick, 60000 - (Date.now() % 60000) + 50);
    };
    tick();
    document.addEventListener('visibilitychange', tick);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', tick); };
  }, []);
  return time;
}
