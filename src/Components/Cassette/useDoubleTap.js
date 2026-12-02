import { useEffect, useRef } from 'react';

// A pointerup handler telling a double tap (or double click) from a single one. The single
// tap is only reported once no second tap has come, so the two never both fire. Phones don't
// reliably send dblclick, hence this.
const WINDOW_MS = 400;
const SLOP_PX = 30;

export const useDoubleTap = (onDouble, onSingle) => {
  const last = useRef(null);
  const timer = useRef(0);
  const handlers = useRef({ onDouble, onSingle });
  handlers.current = { onDouble, onSingle };
  useEffect(() => () => clearTimeout(timer.current), []);

  return (e) => {
    if (e.button > 0) return;
    // when the finger touched, not when this runs: a busy page (the visualizer) runs it late
    const now = e.timeStamp || performance.now();
    const prev = last.current;
    if (prev && now - prev.t < WINDOW_MS && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < SLOP_PX) {
      clearTimeout(timer.current);
      last.current = null;
      handlers.current.onDouble?.(e);
      return;
    }
    last.current = { t: now, x: e.clientX, y: e.clientY };
    clearTimeout(timer.current);
    if (handlers.current.onSingle) timer.current = setTimeout(() => handlers.current.onSingle(), WINDOW_MS);
  };
};
