import { useCallback, useEffect, useState } from 'react';
import { keptPick, pickSong, takeBack } from '../../jukebox';
import { useMember } from '../../member';

// Putting a song in line and taking it back, for everything that can: the wall box, the TV's request
// channel and Crate Brain. note: what came of it, { text, join: the song a visitor has to join for }.
export default function usePicks(state, askSoon) {
  const { user } = useMember();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const say = useCallback((text) => setNote({ text }), []);
  const clear = useCallback(() => setNote(null), []);

  // a note stands for a while, longer if there is a link in it to press
  useEffect(() => {
    if (!note) return undefined;
    const t = setTimeout(clear, note.join ? 20000 : 6000);
    return () => clearTimeout(t);
  }, [note, clear]);

  const send = useCallback(async (what, words) => {
    setBusy(true);
    try {
      await what();
      say(words);
      askSoon();
    } catch (e) {
      say(/^\d+$|fetch/i.test(e.message) ? "That didn't go through. Try again?" : e.message);
    }
    setBusy(false);
  }, [askSoon, say]);

  // where a song already is: on, in line, or neither; mine if it can be taken back
  const where = (code) => {
    const on = state?.now?.code === code;
    const waiting = state?.next.find((p) => p.code === code);
    const by = on ? state.now.by : waiting?.by;
    return { on, waiting: !!waiting, mine: !!by && by === user?.username };
  };
  const pick = (song) => {
    if (busy || !state) return;
    if (user) send(() => pickSong(song.code), `${song.title} is in line.`);
    else setNote({ text: `Members pick the songs. Join, it's free, and ${song.title} goes in line.`, join: song });
  };
  const back = (song) => { if (!busy) send(() => takeBack(song.code), `${song.title} is out.`); };
  // one press for both, on the machines with no room for two buttons
  const press = (song) => {
    const { on, waiting, mine } = where(song.code);
    if (mine) back(song);
    else if (on) say(`${song.title} is on now.`);
    else if (waiting) say(`${song.title} is in line already.`);
    else pick(song);
  };

  // back from joining: the song they picked before goes in line now
  useEffect(() => {
    if (!user) return;
    const kept = keptPick();
    if (kept) send(() => pickSong(kept.code), `You're in. ${kept.title} is in line.`);
  }, [user, send]);

  return { user, busy, note, say, clear, where, pick, back, press };
}
