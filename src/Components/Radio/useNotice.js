import { useCallback, useEffect, useRef, useState } from 'react';
import { dlog } from '../../debugLog';

// A short note on the radio's screen in place of the usual text (skipping, a cast problem).
export default function useNotice() {
  const [notice, setNotice] = useState(null);
  const timer = useRef(null);
  const say = useCallback((text, ms = 3000) => {
    clearTimeout(timer.current);
    setNotice(text);
    dlog('radio says', text);
    timer.current = setTimeout(() => setNotice(null), ms);
  }, []);
  const hush = useCallback(() => setNotice(null), []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { notice, say, hush };
}
