import { useEffect, useState } from 'react';

// whether a media query holds, kept right as the window changes
export default function useMedia(q) {
  const [on, setOn] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const query = window.matchMedia(q);
    const onChange = () => setOn(query.matches);
    onChange();
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [q]);
  return on;
}
