import { useCallback, useEffect, useState } from 'react';
import { loadCrate } from '../../jukebox';

// Every record there is, once something wants it (on).
export default function useCrate(on) {
  const [crate, setCrate] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    loadCrate().then(setCrate, () => setFailed(true));
  }, []);
  useEffect(() => { if (on) load(); }, [on, load]);
  return { crate, failed, load };
}
