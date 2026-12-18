import { useCallback, useEffect, useRef, useState } from 'react';
import { dlog } from '../../debugLog';

// Grab: an admin hears something on the radio they want to DJ, and its album goes onto
// pioneer as MP3s (worker/grab.js -> Whatbox radio/grab.sh in softboys-club).
//
// Nobody else sees anything: the controls only come alive when /api/status says the
// logged-in member may grab. Where the gesture lives is up to the caller: `hold` is a set
// of props for a press-and-hold on any element, `grab()` does it outright (a button, a
// menu item...). Progress shows on the radio's screen through `say`.

const HOLD_MS = 600;
const POLL_MS = 8000;
const POLL_FOR_MS = 12 * 60 * 1000;   // a big album at V0 takes a few minutes
const MOUNT = /^\/[a-z0-9]{1,24}$/;

const sameSong = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

export default function useGrab(track, say) {
  const [grabber, setGrabber] = useState(false);
  const [busy, setBusy] = useState(false);
  const poll = useRef(null);
  const hold = useRef(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/status', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => { if (alive) setGrabber(!!s?.user?.grabber); })
      .catch(() => {});
    return () => { alive = false; clearInterval(poll.current); clearTimeout(hold.current); };
  }, []);

  const grabbable = grabber && !!track && track.kind !== 'video' && track.id !== '/live'
    && MOUNT.test(track.id) && !!track.title;

  // what the server said about this song, once it's settled
  const watch = (mount, title) => {
    const until = Date.now() + POLL_FOR_MS;
    clearInterval(poll.current);
    poll.current = setInterval(async () => {
      if (Date.now() > until) { clearInterval(poll.current); setBusy(false); return; }
      try {
        const r = await fetch('/api/grab', { credentials: 'same-origin' });
        if (!r.ok) return;
        const { grabs } = await r.json();
        const g = grabs.find((x) => x.mount === mount && sameSong(x.title, title));
        if (!g || g.status === 'converting') return;
        clearInterval(poll.current);
        setBusy(false);
        dlog('grab done', g);
        say({
          'on pioneer': `On pioneer: ${g.folder}`,
          'already on pioneer': `Already on pioneer: ${g.folder}`,
          'not found': "Couldn't find that song's album.",
        }[g.status] || `Grab failed: ${g.folder || title}`, 7000);
      } catch { /* try again next tick */ }
    }, POLL_MS);
  };

  const grab = useCallback(async () => {
    if (!grabbable || busy) return;
    const mount = track.id.slice(1);
    const title = track.title;
    setBusy(true);
    navigator.vibrate?.(40);
    say('Grabbing the album for pioneer...', 4000);
    try {
      const r = await fetch('/api/grab', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mount, title }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || String(r.status));
      dlog('grab queued', { mount, title });
      say('Grabbed. Converting, on pioneer in a few minutes.', 5000);
      watch(mount, title);
    } catch (e) {
      setBusy(false);
      say(`Couldn't grab: ${e.message}`, 5000);
    }
  }, [grabbable, busy, track, say]);

  // The lock screen's ⏮ (also headphone and car "previous" buttons): live radio has no
  // previous song, so for admins it grabs. Without a handler the phone doesn't show ⏮ at all.
  const grabRef = useRef(grab);
  grabRef.current = grab;
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('previoustrack', grabbable ? () => grabRef.current() : null);
    } catch { /* this browser has no ⏮ */ }
  }, [grabbable]);
  useEffect(() => () => {
    try { navigator.mediaSession?.setActionHandler('previoustrack', null); } catch { /* none */ }
  }, []);

  // press and hold (touch or mouse); moving or letting go early cancels
  const cancel = () => clearTimeout(hold.current);
  const holdProps = grabbable ? {
    onPointerDown: () => { cancel(); hold.current = setTimeout(grab, HOLD_MS); },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e) => e.preventDefault(),   // a long press on a phone opens the copy menu
    style: { userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', cursor: 'pointer' },
    title: busy ? 'Grabbing...' : 'Hold to grab the album onto pioneer',
  } : {};

  return { grabbable, busy, grab, hold: holdProps };
}
