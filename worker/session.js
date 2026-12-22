// Who's asking: the login cookie and the sessions table. One login covers softboys.club,
// pioneer.softboys.club and vip.softboys.club.

import { json, now, Oops, isLocal } from './lib.js';
import { newToken, sha256 } from './crypto.js';

export const COOKIE = 'sbc_session';
const SESSION_DAYS = 90;

// Host-only when testing locally.
const cookie = (env, value, maxAge) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}${isLocal(env) ? '' : '; Domain=.softboys.club'}`;

function readCookie(request) {
  const m = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? m[1] : null;
}

// Answers with body, logged in.
export async function startSession(env, userId, body) {
  const token = newToken();
  const t = now();
  const seconds = SESSION_DAYS * 86400;
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), userId, t, t + seconds).run();
  return json(body, 200, { 'set-cookie': cookie(env, token, seconds) });
}

// Answers with body, logged out.
export async function endSession(request, env, body) {
  const token = readCookie(request);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return json(body, 200, { 'set-cookie': cookie(env, '', 0) });
}

// The users row (plus this session's token_hash), or null.
export async function currentUser(request, env) {
  const token = readCookie(request);
  if (!token) return null;
  return env.DB.prepare(
    `SELECT u.*, s.token_hash FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`
  ).bind(await sha256(token), now()).first();
}

export async function needUser(request, env) {
  const user = await currentUser(request, env);
  if (!user) throw new Oops(401, 'Log in first.');
  return user;
}

// Admins run the house: they write to the whole club (dispatch), fill pioneer (grab) and
// delete from it. Keep shared logins (like pioneer) members.
export const isAdmin = (user) => !!user && user.role === 'admin';

export async function needAdmin(request, env, refusal) {
  const user = await needUser(request, env);
  if (!isAdmin(user)) throw new Oops(403, refusal);
  return user;
}
