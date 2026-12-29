// The jukebox: one live tape (/jukebox) that members fill by picking songs, with Crate Brain choosing
// what follows when nobody is picking. The station itself is radio/jukebox.js in softboys-club; picks
// go through worker/jukebox.js. This file is what the page knows about it, without how it looks.
//
// From <JUKEBOX_URL>/, for everyone:
//   state.json    { now, next, goesWell, played }: what's on, who's in line (404: it's off)
//   crate.json    every record and song that can be picked
//   stories.json  what's known about the records
//   covers/<record id>.webp

import { api } from './member.js';

const JUKEBOX_URL = import.meta.env?.REACT_APP_JUKEBOX_URL || 'https://nginx.softboys.club/jukebox';

export const MOUNT = '/jukebox';

// The same thing in every skin, except that ansi has the aux cord and pirate a pirate radio.
// tape: what its tape is called. door: what the way in says.
const FRONTS = {
  ansi: { front: 'aux', tape: 'aux', door: 'get on aux' },
  pirate: { front: 'pirate', tape: 'pirate radio', door: 'pirate radio' },
};
export const frontOf = (theme) => FRONTS[theme] || { front: 'jukebox', tape: 'jukebox', door: 'jukebox' };

// The station list, with the jukebox's tape named the way the skin has it.
export const nameTape = (tracks, theme) =>
  tracks && tracks.map((t) => (t.id === MOUNT ? { ...t, station: frontOf(theme).tape } : t));

const get = async (file, init) => {
  const res = await fetch(`${JUKEBOX_URL}/${file}`, { signal: AbortSignal.timeout?.(15000), ...init });
  if (!res.ok) throw Object.assign(new Error(`jukebox ${file}: ${res.status}`), { status: res.status });
  return res.json();
};

// What's on and who's in line, or null when the jukebox is off.
export const fetchState = async () => {
  try {
    const { now, next, goesWell, played } = await get('state.json', { cache: 'no-store' });
    return { now: now || null, next: next || [], goesWell: goesWell || [], played: played || [] };
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
};

// Letters only, without accents, for searching: "Beyoncé" is found by "beyonce".
const plain = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// crate.json made easy to look things up in.
export const readCrate = ({ scenes, records, songs }) => {
  const byId = new Map(records.map((r) => [r.id, { id: r.id, artist: r.a, title: r.t, year: r.y, label: r.l, scene: scenes[r.s], cover: r.c ? `${JUKEBOX_URL}/covers/${r.id}.webp` : null, songs: [] }]));
  const all = songs.map(([code, id, artist, title, secs, bpm, key, next]) => {
    const record = byId.get(id);
    const song = { code, record, artist, title, secs, bpm, key, next, find: plain(`${artist} ${title} ${record.title}`) };
    record.songs.push(song);
    return song;
  });
  all.forEach((s) => { s.next = s.next.map((i) => all[i]); });
  const shelves = scenes
    .map((name) => ({ name, records: [...byId.values()].filter((r) => r.scene === name) }))
    .filter((s) => s.records.length);
  return { records: [...byId.values()], shelves, songs: all, song: new Map(all.map((s) => [s.code, s])) };
};

// Songs with every word of the search in them; the ones whose title or artist starts with it first.
export const search = (crate, text, max = 60) => {
  const words = plain(text).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const whole = words.join(' ');
  const first = (s) => (plain(s.title).startsWith(whole) || plain(s.artist).startsWith(whole) ? 0 : 1);
  return crate.songs.filter((s) => words.every((w) => s.find.includes(w)))
    .map((s, i) => ({ s, i, f: first(s) })).sort((a, b) => a.f - b.f || a.i - b.i).slice(0, max).map((x) => x.s);
};

// each is fetched once, when it's first needed; a failed try can be repeated
const once = (load) => {
  let got = null;
  return () => (got ||= load().catch((e) => { got = null; throw e; }));
};
export const loadCrate = once(async () => readCrate(await get('crate.json')));
export const loadStories = once(() => get('stories.json'));

export const pickSong = (code) => api('jukebox', { code });
export const takeBack = (code) => api('jukebox/back', { code });

// ---- pick, then join ----
// A visitor's pick waits here while they join or log in, and goes in line when they're back
// (/join/ sends them to BACK).

const KEPT = 'sbc.pick';
const KEEP_FOR = 3600e3;
export const JOIN = `/join/?next=${encodeURIComponent('https://softboys.club/?jukebox')}`;

export const keepPick = (song, now = Date.now()) => {
  try {
    localStorage.setItem(KEPT, JSON.stringify({ code: song.code, title: song.title, at: now }));
  } catch {
    // private browsing: they pick it again after joining
  }
};
// The pick that was waiting, once: it's gone from the browser after this.
export const keptPick = (now = Date.now()) => {
  try {
    const pick = JSON.parse(localStorage.getItem(KEPT));
    localStorage.removeItem(KEPT);
    return pick && /^[\w-]{7}$/.test(pick.code) && now - pick.at < KEEP_FOR ? pick : null;
  } catch {
    return null;
  }
};
