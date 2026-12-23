// Liked songs: the + on the radio's screen and [like] in pioneer's player keep a song on the
// member's folio (vip.softboys.club). The same song liked in both places is one row.
//
//   GET  /api/likes            { likes: [{ id, title, station, path, liked_at }] }, newest first
//   POST /api/likes            { title, station?, path? }: radio songs carry the station's name,
//                              pioneer's their path ("Album/01 Song.mp3"), which makes them playable
//   POST /api/likes/remove     { id } or { title }

import { json, now, Oops } from './lib.js';
import { needUser } from './session.js';

const MAX_LIKES = 1000;

const line = (s, max) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);

// What makes two titles the same song: not the case, nor "[FLAC]" or a file extension. Other
// brackets do: "[Foul Play Remix]" is another version. Word by word, not one pattern for the whole
// bracket: a made-up title could keep that busy for good.
const FORMAT = /^(flac|mp3|m4a|aac|320|256|v0|v2|web|cd|vinyl|lossless|[\d.]*(bit|khz|kbps))$/;
const isFormat = (inside) => {
  const words = inside.replace(/(\d)[\s-](?=(bit|khz|kbps))/g, '$1')   // "44.1 khz", "24-bit"
    .split(/[\s\-_/,]+|(?<!\d)\.|\.(?!\d)/).filter(Boolean);
  return words.length > 0 && words.every((w) => FORMAT.test(w));
};
const keyOf = (title) => title.toLowerCase()
  .replace(/\[([^[\]]*)\]/g, (all, inside) => (isFormat(inside) ? ' ' : all)).replace(/\.(flac|mp3|m4a|ogg|opus|wav|aac)$/, '').replace(/\s+/g, ' ').trim() || title.toLowerCase();

export async function likes({ request, env }) {
  const user = await needUser(request, env);
  const { results } = await env.DB.prepare(
    'SELECT id, title, station, path, liked_at FROM likes WHERE user_id = ? ORDER BY liked_at DESC, id DESC'
  ).bind(user.id).all();
  return json({ likes: results });
}

export async function like({ request, env, body }) {
  const user = await needUser(request, env);
  const title = line(body.title, 300);
  if (!title) throw new Oops(400, 'No song title to save yet.');
  const path = String(body.path || '').replace(/^\/+/, '').slice(0, 600) || null;
  const row = await env.DB.prepare(
    `INSERT INTO likes (user_id, song, title, station, path, liked_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6
     WHERE (SELECT COUNT(*) FROM likes WHERE user_id = ?1) < ?7
        OR EXISTS (SELECT 1 FROM likes WHERE user_id = ?1 AND song = ?2)
     ON CONFLICT(user_id, song) DO UPDATE SET station = COALESCE(station, ?4), path = COALESCE(?5, path)
     RETURNING id`
  ).bind(user.id, keyOf(title), title, line(body.station, 80) || null, path, now(), MAX_LIKES).first();
  if (!row) throw new Oops(409, `Your list is full (${MAX_LIKES} songs). Take some off in your folio.`);
  return json({ ok: true, id: row.id });
}

export async function unlike({ request, env, body }) {
  const user = await needUser(request, env);
  const title = line(body.title, 300);
  // by title too: songs liked before versions were told apart are kept under a shorter key
  await env.DB.prepare('DELETE FROM likes WHERE user_id = ? AND (id = ? OR song = ? OR title = ?)')
    .bind(user.id, Number(body.id) || 0, keyOf(title), title).run();
  return json({ ok: true });
}
