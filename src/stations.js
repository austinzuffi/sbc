// Reads the list of live stations from Icecast's status page.

const ICECAST = import.meta.env?.REACT_APP_ICECAST_URL ?? '';

// "http://icecast.softboys.club:24836/ozric" -> "/ozric"
const mountOf = (listenurl) => {
  try {
    return new URL(listenurl).pathname;
  } catch {
    return listenurl.slice(listenurl.lastIndexOf('/'));
  }
};

// Icecast sends nothing for none, an object for one, an array for more.
const list = (x) => [].concat(x ?? []);

// The songs before the one on now, newest first. Icecast keeps the last ten titles, oldest
// first, the one on now at the end; older versions wrap them in trackList.track.
const playedBefore = (source, title) => {
  const { trackList } = source.playlist || {};
  const titles = list(trackList?.track ?? trackList).map((t) => String(t?.title ?? '').trim()).filter(Boolean).reverse();
  // a title sent twice in a row is one song; joined up first, so the song on now can't stay behind
  const songs = titles.filter((t, i) => t !== titles[i - 1]);
  return songs[0] === title?.trim() ? songs.slice(1) : songs;
};

// The same songs with a key each that stays theirs when a newer song goes on top, so the list
// doesn't lose your place (or the keyboard's). A song that's in there twice is told apart by
// counting from the oldest.
export const withKeys = (recent) => recent.map((title, i) => ({ title, key: `${title} ${recent.slice(i + 1).filter((t) => t === title).length}` }));

// A station is identified by its mount, which stays the same while other stations come and go.
const toTrack = (s) => {
  const mount = mountOf(s.listenurl);
  const type = s.server_type || s['content-type'] || '';
  // as text: a song called 1979 could arrive as a number
  const title = String(s.title || s['display-title'] || '') || null;
  return {
    id: mount,
    // video streams go to the TV, everything else is a tape for the radio
    kind: /^video\//i.test(type) || /\.webm$/i.test(mount) ? 'video' : 'audio',
    url: ICECAST + mount,
    genre: s.genre || null,
    title,
    station: s.server_name || null,
    desc: s.server_description || null,
    recent: playedBefore(s, title)
  };
};

export const readStations = (status) =>
  list(status.icestats.source).filter((s) => s && s.listenurl).map(toTrack);

// The new list, but with last time's objects wherever nothing changed (and last time's list if
// nothing did at all), so a check every 10 seconds only redraws the tapes that are different.
export const keepSame = (prev, next) => {
  if (!prev) return next;
  const before = new Map(prev.map((t) => [t.id, t]));
  const merged = next.map((t) => {
    const old = before.get(t.id);
    return old && JSON.stringify(old) === JSON.stringify(t) ? old : t;
  });
  return merged.length === prev.length && merged.every((t, i) => t === prev[i]) ? prev : merged;
};

export const fetchStations = async () => {
  // an answer that never comes must not stop the checks after it
  const res = await fetch(`${ICECAST}/status-json.xsl`, { cache: 'no-store', signal: AbortSignal.timeout?.(10000) });
  if (!res.ok) throw new Error(`icecast answered ${res.status}`);
  return readStations(await res.json());
};
