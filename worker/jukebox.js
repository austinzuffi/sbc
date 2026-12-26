// The jukebox: a member picks a song and everyone hears it on the /jukebox station. The picking
// itself (turns, limits, what follows) is radio/jukebox.js in softboys-club; this only passes on who
// wants what. The page reads what's on and what's next from nginx.softboys.club/jukebox/state.json.
//
//   POST /api/jukebox       { code }  put a song in line. code: the song's 7-character code, the
//                                     same as in its pioneer share link
//   POST /api/jukebox/back  { code }  take your own song back: out of the line, or off if it's on
//
// Both become PUT nginx.softboys.club/jukebox/q/<ms>-<code>, body = the username ("-username" to
// take back), with BACKSTAGE_KEY, like grab.js.

import { count, json, Oops } from './lib.js';
import { needUser } from './session.js';
import { whatbox } from './whatbox.js';

const EACH = 5;   // songs one member can have waiting; the same in radio/jukebox.js
const OFF = 'The jukebox is off right now.';

async function asked(request, env, body) {
  const user = await needUser(request, env);
  const code = String(body.code || '');
  if (!/^[\w-]{7}$/.test(code)) throw new Oops(400, "That song isn't in the jukebox.");
  if (!env.BACKSTAGE_KEY) throw new Oops(503, OFF);
  if (!(await count(env, { [`jukebox:${user.id}`]: 40 }, 600))) throw new Oops(429, 'Easy on the buttons. Try again in a few minutes.');
  const res = await whatbox(env, '/jukebox/state.json');
  if (res.status === 404) throw new Oops(503, OFF);
  if (!res.ok) throw new Error(`jukebox state: nginx answered ${res.status}`);
  const { now, next } = await res.json();
  return { user, code, now, next: next || [] };
}

async function put(env, code, text) {
  const res = await whatbox(env, `/jukebox/q/${Date.now()}-${code}`, {
    method: 'PUT', headers: { 'content-type': 'text/plain; charset=utf-8' }, body: text,
  });
  if (res.status === 404) throw new Oops(503, OFF);
  if (!res.ok) throw new Error(`jukebox queue: nginx answered ${res.status}`);
  return json({ ok: true }, 202);
}

export async function pick({ request, env, body }) {
  const { user, code, next } = await asked(request, env, body);
  const waiting = next.find((p) => p.code === code);
  if (waiting) throw new Oops(409, waiting.by === user.username ? 'You already have that one in line.' : `${waiting.by} already has that one in line.`);
  if (next.filter((p) => p.by === user.username).length >= EACH) throw new Oops(409, `You have ${EACH} songs in line. Let one play first.`);
  return put(env, code, user.username);
}

export async function takeBack({ request, env, body }) {
  const { user, code, now, next } = await asked(request, env, body);
  if (![now, ...next].some((p) => p && p.code === code && p.by === user.username)) throw new Oops(409, "That one isn't yours, or it's already over.");
  return put(env, code, `-${user.username}`);
}
