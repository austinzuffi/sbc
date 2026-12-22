import { useEffect, useState } from 'react';
import { dlog } from '../../debugLog';

// AirPlay (Safari only: iPhone, iPad, Mac): Safari says when an AirPlay device is on the
// network, and shows its own picker. The page's <audio> plays there as it is: play / pause /
// the knob keep working the page's player.
export default function useAirplay(audioRef) {
  const [state, setState] = useState({ available: false, on: false });
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !window.WebKitPlaybackTargetAvailabilityEvent) return undefined;
    const onAvailable = (e) => setState((a) => ({ ...a, available: e.availability === 'available' }));
    const onTarget = () => setState((a) => ({ ...a, on: !!el.webkitCurrentPlaybackTargetIsWireless }));
    el.addEventListener('webkitplaybacktargetavailabilitychanged', onAvailable);
    el.addEventListener('webkitcurrentplaybacktargetiswirelesschanged', onTarget);
    return () => {
      el.removeEventListener('webkitplaybacktargetavailabilitychanged', onAvailable);
      el.removeEventListener('webkitcurrentplaybacktargetiswirelesschanged', onTarget);
    };
  }, [audioRef]);
  const pick = () => {
    dlog('airplay picker', { on: state.on });
    audioRef.current?.webkitShowPlaybackTargetPicker?.();
  };
  return { ...state, pick };
}
