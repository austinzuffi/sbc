// What can be picked without going inside: the hundred songs behind the wall box's letters and
// numbers, and the TV's request channel, where every record has a number. Both change every day, the
// same for everyone.

export const LETTERS = 'ABCDEFGHJK';     // no I: it looks like a 1
export const NUMBERS = '1234567890';
const COLUMN = 5;
export const PAGE = COLUMN * 2;
const PAGES = (LETTERS.length * NUMBERS.length) / PAGE;

export const dayOf = (date = new Date()) => Math.floor(date / 864e5);

// the same numbers for the same seed (mulberry32)
const dice = (seed) => {
  let a = Math.imul(seed + 1, 0x9E3779B1);
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const shuffled = (list, roll) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

// Page 0 is A1-A5 and B1-B5, page 4 ends at K5, and page 5 starts over at A6.
export const labelOf = (page, i) => LETTERS[(page % 5) * 2 + Math.floor(i / COLUMN)] + NUMBERS[(page >= 5 ? COLUMN : 0) + (i % COLUMN)];
export const placeOf = (letter, number) => {
  const l = LETTERS.indexOf(letter), n = NUMBERS.indexOf(number);
  if (l < 0 || n < 0) return null;
  return { page: Math.floor(l / 2) + (n >= COLUMN ? 5 : 0), i: (l % 2) * COLUMN + (n % COLUMN) };
};

// "Artist - Song", as the station says it
export const split = (title) => {
  const [artist, ...song] = (title || '').split(' - ');
  return song.length ? { artist, title: song.join(' - ') } : { artist: '', title: title || '' };
};

// The first page follows the song that's on; the others are a kind of music each, today's nine. With
// no crate yet there is only the first.
export const wallPages = (crate, goesWell, day) => {
  const first = goesWell.map((g) => crate?.song.get(g.code) || { code: g.code, ...split(g.title) });
  // the station names a few: what goes well after those, and after that, fills the page
  const have = new Set(first.map((s) => s.code));
  for (const song of first) {
    for (const s of song.next || []) if (first.length < PAGE && !have.has(s.code)) { have.add(s.code); first.push(s); }
  }
  const pages = [{ name: null, songs: first.slice(0, PAGE) }];
  if (!crate) return pages;
  const roll = dice(day);
  for (const shelf of shuffled(crate.shelves.filter((s) => s.records.length > 2), roll).slice(0, PAGES - 1)) {
    // a song from each record before a second one from any
    const piles = shuffled(shelf.records, roll).map((r) => shuffled(r.songs, roll));
    const songs = [];
    for (let n = 0; songs.length < PAGE && piles.some((p) => p[n]); n++) songs.push(...piles.map((p) => p[n]).filter(Boolean));
    pages.push({ name: shelf.name, songs: songs.slice(0, PAGE) });
  }
  return pages;
};

// A record's number: on its page inside, and on the TV.
export const numberOf = (record) => String(100 + record.id);

// The request channel: a record keeps its number, and offers another of its songs every day.
export const requestMenu = (crate, day) => crate.records.filter((r) => r.songs.length).map((r) => ({
  number: numberOf(r),
  song: r.songs[Math.floor(dice(day * 1009 + r.id)() * r.songs.length)],
}));

// ---- the pages of covers inside ----

const WORDS = 42;      // px under a cover for its name
// How a rack of this size is laid out: leaves side by side, and the covers on each. A stacked one (a
// phone) scrolls with the page, so it is as tall as it likes.
export const rackOf = (width, height, stacked) => {
  const leaves = width >= 640 ? 2 : 1;
  const leaf = width / leaves - 24;
  if (stacked) {
    const cols = Math.max(3, Math.floor(leaf / 130)), rows = leaves === 2 ? 2 : 3;
    return { leaves, cols, rows, cover: Math.floor(leaf / cols) - 10 };
  }
  // whichever rows and columns show the most cover: that fills the leaf, and keeps them big
  let best = { cover: 0, cols: 0, rows: 0 };
  for (let rows = 1; rows <= 6; rows++) {
    for (let cols = 2; cols <= 8; cols++) {
      const cover = Math.floor(Math.min(200, (height - 20) / rows - WORDS, leaf / cols)) - 10;
      if (cover > 0 && rows * cols * cover ** 2 > best.rows * best.cols * best.cover ** 2) best = { leaves, cols, rows, cover };
    }
  }
  if (!best.cover) best = { leaves, cols: 3, rows: 1, cover: 40 };   // no height to speak of
  return best;
};
