// What the portal reads out of the station list.

// Every station's earlier songs in one list. Icecast doesn't say when a song was played, only the
// order on its own station, so the stations take turns: everyone's last song, then everyone's
// second to last, and so on.
export const justPlayed = (stations) => {
  const longest = Math.max(0, ...stations.map((s) => s.recent.length));
  const rows = [];
  for (let i = 0; i < longest; i++) {
    for (const station of stations) {
      if (station.recent[i]) rows.push({ key: `${station.id} ${i}`, title: station.recent[i], station });
    }
  }
  return rows;
};

// A station's genre as separate words: "Folk, Roots & Bluegrass" splits at the commas, and a
// plain row of three words or more ("electro funk 80s") at the spaces. Two words are one genre
// ("jazz hop").
export const genres = (genre) => {
  const text = (genre || '').trim();
  const parts = /[,;&/|]/.test(text) ? text.split(/[,;&/|]/) : text.split(/\s+/);
  const words = !/[,;&/|]/.test(text) && parts.length < 3 ? [text] : parts;
  return [...new Set(words.map((w) => w.trim()).filter(Boolean))];
};

// Icecast fills a missing description with "Unspecified description", which doesn't count.
export const about = (station) => {
  const desc = (station.desc || '').trim();
  return /^unspecified description$/i.test(desc) ? '' : desc;
};
