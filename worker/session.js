// Who's asking: the login cookie and the sessions table. One login covers softboys.club,
// pioneer.softboys.club and vip.softboys.club.

import { count, json, now, Oops, isLocal, uncount } from './lib.js';
import { checkPassword, newToken, sha256 } from './crypto.js';

export const COOKIE = 'sbc_session';
const SESSION_DAYS = 90;

// Host-only when testing locally.
const cookie = (env, value, maxAge) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}${isLocal(env) ? '' : '; Domain=.softboys.club'}`;

function readCookie(request) {
  const m = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? m[1] : null;
}

// Answers with body, logged in. passHash: the password hash that was checked; if it has changed
// since (a new password, saved meanwhile), nobody gets in. codeAt: when a texted code let them in.
export async function startSession(env, userId, body, { passHash = null, codeAt = null } = {}) {
  const token = newToken();
  const t = now();
  const seconds = SESSION_DAYS * 86400;
  const made = await env.DB.prepare(
    `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, code_at)
     SELECT ?1, id, ?3, ?4, ?5 FROM users WHERE id = ?2 AND pass_hash = COALESCE(?6, pass_hash) RETURNING user_id`
  ).bind(await sha256(token), userId, t, t + seconds, codeAt, passHash).first();
  if (!made) throw new Oops(401, 'Wrong username or password.');
  return json(body, 200, { 'set-cookie': cookie(env, token, seconds) });
}

// Answers with body, logged out.
export async function endSession(request, env, body) {
  const token = readCookie(request);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return json(body, 200, { 'set-cookie': cookie(env, '', 0) });
}

// The users row (plus this session's token_hash and code_at), or null.
export async function currentUser(request, env) {
  const token = readCookie(request);
  if (!token) return null;
  return env.DB.prepare(
    `SELECT u.*, s.token_hash, s.code_at FROM sessions s JOIN users u ON u.id = s.user_id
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

// Before anything that could lock the member out of their own account: the password again, so a
// phone left lying around isn't enough. A login by texted code (a forgotten password) may do
// without for a while.
const CODE_LOGIN_MINUTES = 30;
export const passwordNeeded = (user) => !(user.code_at && user.code_at > now() - CODE_LOGIN_MINUTES * 60);

export async function needPassword(env, user, password) {
  if (!password) {
    throw new Oops(400, user.code_at && passwordNeeded(user)
      ? 'Type your current password. Forgotten it? Check out, then log in with "Text me a code instead" again.'
      : 'Type your current password too.', { passwordNeeded: true });
  }
  const tried = await count(env, { [`pass:${user.id}`]: 10 }, 900);
  if (!tried) throw new Oops(429, 'Too many wrong tries. Wait 15 minutes.');
  if (!(await checkPassword(String(password), user.pass_hash))) throw new Oops(401, 'Wrong password.');
  await uncount(env, tried);
}

export async function needAdmin(request, env, refusal) {
  const user = await needUser(request, env);
  if (!isAdmin(user)) throw new Oops(403, refusal);
  return user;
}
