import { useEffect, useState } from 'react';

// Is the page on the ansi theme? (App sets it on <html data-theme>.) The ansi radio has its
// own LCD screen (AnsiLcd), whose dot graph stands in for the tape's equalizer.
const isAnsi = () => document.documentElement.dataset.theme === 'ansi';

export const useAnsi = () => {
  const [ansi, setAnsi] = useState(isAnsi);
  useEffect(() => {
    setAnsi(isAnsi());
    const mo = new MutationObserver(() => setAnsi(isAnsi()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  return ansi;
};
