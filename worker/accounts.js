// Members: the door (sign-up), login, password, mobile number, and leaving.

import {
  cleanPassword, cleanPhone, cleanUsername, countSince, ipOf, isTaken, json, needDoorOpen, needHuman,
  note, now, doorOpen, Oops,
} from './lib.js';
import { checkPassword, DUMMY_HASH, hashPassword } from './crypto.js';
import { currentUser, endSession, isAdmin, needUser, startSession } from './session.js';
import { CONSENT_TEXT, sendCode, textsLive, useCode } from './texts.js';

const JOINS_PER_IP_HOUR = 5;
const FAILS_PER_15_MIN = 10;

// What every page asks first: is the door open, the bot check key, and who's logged in.
export async function status({ request, env }) {
  const user = await currentUser(request, env);
  return json({
    open: doorOpen(env),
    textsLive: textsLive(env),
    turnstileSiteKey: env.TURNSTILE_SITE_KEY || null,
    user: user && { ...member(user), dispatcher: isAdmin(user), grabber: isAdmin(user) },
  });
}

// What a member's own page (the folio) shows about them.
const member = (u) => ({
  username: u.username,
  role: u.role,
  number: u.id,
  joined: u.created_at,
  phoneEnds: u.phone ? u.phone.slice(-4) : null,
  phoneConfirmed: !!u.phone_confirmed,
  texts: !!u.phone && !!u.sms_consent_at && !u.sms_opted_out_at,
});

// ---- joining ----

// The number is optional. With texts live, a number gets a code first (joinConfirm makes the
// account); otherwise the account is made right away, the number unconfirmed.
export async function join({ request, env, body }) {
  needDoorOpen(env);
  const username = cleanUsername(body.username);
  const password = cleanPassword(body.password);
  const phone = String(body.phone || '').trim() ? cleanPhone(body.phone) : null;
  const consent = body.smsConsent === true;
  if (consent && !phone) throw new Oops(400, 'Add your mobile number for the texts, or untick the box.');
  // Sign-ups per address: the bot check is the main guard, this is the backstop.
  const from = `join:${ipOf(request)}`;
  if (await countSince(env, from, 3600) >= JOINS_PER_IP_HOUR) throw new Oops(429, 'Too many sign-ups from here. Try again in an hour.');
  await needHuman(request, env, body.turnstile);

  const taken = await env.DB.prepare(
    'SELECT (SELECT 1 FROM users WHERE username = ?1) AS name, (SELECT 1 FROM users WHERE phone = ?2) AS phone'
  ).bind(username, phone).first();
  if (taken.name) throw new Oops(409, 'That username is taken.');
  if (taken.phone) throw new Oops(409, 'That number already has an account. Log in, or leave the number off.');

  const account = { username, pass_hash: await hashPassword(password), consent };
  if (phone && textsLive(env)) return json(await sendCode(request, env, 'join', phone, account));
  await note(env, from);
  return makeAccount(env, { ...account, phone }, null);
}

// Step 2 of joining: the right code creates the account and logs in.
export async function joinConfirm({ env, body }) {
  needDoorOpen(env);
  return makeAccount(env, await useCode(env, 'join', body), now());
}

async function makeAccount(env, { username, pass_hash, phone, consent }, confirmedAt) {
  const t = now();
  try {
    const user = await env.DB.prepare(
      `INSERT INTO users (username, pass_hash, phone, phone_confirmed, sms_consent_at, sms_consent_text, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) RETURNING id`
    ).bind(username, pass_hash, phone, confirmedAt, consent ? t : null, consent ? CONSENT_TEXT : null, t).first();
    return startSession(env, user.id, { ok: true, username, joined: true });
  } catch (e) {
    if (isTaken(e)) throw new Oops(409, 'Someone just took that username or number. Start again with another.');
    throw e;
  }
}

// ---- logging in ----

const typedName = (body) => String(body.username || '').trim().toLowerCase();

export async function login({ request, env, body }) {
  const username = typedName(body);
  const keys = [`login:${username}`, `ip:${ipOf(request)}`];
  const [byName, byIp] = await Promise.all(keys.map((k) => countSince(env, k, 900)));
  if (byName >= FAILS_PER_15_MIN || byIp >= FAILS_PER_15_MIN * 3) {
    throw new Oops(429, 'Too many wrong tries. Wait 15 minutes, or use "text me a code".');
  }
  const user = await env.DB.prepare('SELECT id, pass_hash FROM users WHERE username = ?').bind(username).first();
  const ok = await checkPassword(String(body.password || ''), user ? user.pass_hash : DUMMY_HASH);
  if (!user || !ok) {
    await Promise.all(keys.map((k) => note(env, k)));
    throw new Oops(401, 'Wrong username or password.');
  }
  return startSession(env, user.id, { ok: true, username });
}

// "Text me a code instead" (also the way back in after a forgotten password).
export async function loginCode({ request, env, body }) {
  needDoorOpen(env);
  if (!textsLive(env)) throw new Oops(503, "Texted codes aren't on yet. Log in with your password.");
  await needHuman(request, env, body.turnstile);
  const user = await env.DB.prepare('SELECT id, phone, sms_opted_out_at FROM users WHERE username = ?').bind(typedName(body)).first();
  if (!user) throw new Oops(404, 'No member by that username.');
  if (!user.phone) throw new Oops(409, 'No mobile number on that account. Log in with your password.');
  if (user.sms_opted_out_at) throw new Oops(409, 'Texts are stopped for your number. Text START to the club number first, or log in with your password.');
  const sent = await sendCode(request, env, 'login', user.phone, { user_id: user.id });
  // Only the last 4 digits: the username alone shouldn't reveal someone's number.
  return json({ ...sent, phone: `(•••) •••-${user.phone.slice(-4)}` });
}

export async function loginCodeConfirm({ env, body }) {
  needDoorOpen(env);
  const { user_id, phone } = await useCode(env, 'login', body);
  const user = await env.DB.prepare('SELECT username FROM users WHERE id = ?').bind(user_id).first();
  if (!user) throw new Oops(404, 'That account is gone.');
  // The code reached the phone: that confirms the number.
  await env.DB.prepare('UPDATE users SET phone_confirmed = ? WHERE id = ? AND phone = ? AND phone_confirmed IS NULL')
    .bind(now(), user_id, phone).run();
  return startSession(env, user_id, { ok: true, username: user.username });
}

export const logout = ({ request, env }) => endSession(request, env, { ok: true });

// ---- the folio's switches ----

// Add or change the mobile number. With texts live a code confirms it first (setPhoneConfirm);
// without, it's saved unconfirmed.
export async function setPhone({ request, env, body }) {
  const user = await needUser(request, env);
  const phone = cleanPhone(body.phone);
  if (phone === user.phone && (user.phone_confirmed || !textsLive(env))) return json({ ok: true, user: member(user) });
  const other = await env.DB.prepare('SELECT 1 FROM users WHERE phone = ? AND id != ?').bind(phone, user.id).first();
  if (other) throw new Oops(409, 'That number is on another account.');
  if (textsLive(env)) return json(await sendCode(request, env, 'phone', phone, { user_id: user.id }));
  return savePhone(env, user, phone, null);
}

export async function setPhoneConfirm({ request, env, body }) {
  const user = await needUser(request, env);
  const { phone } = await useCode(env, 'phone', body, user.id);
  return savePhone(env, user, phone, now());
}

// A new number drops the texts opt-in: that was agreed for the old one.
async function savePhone(env, user, phone, confirmedAt) {
  try {
    const saved = await env.DB.prepare(
      `UPDATE users SET phone = ?1, phone_confirmed = ?2,
         sms_consent_at = CASE WHEN ?3 THEN sms_consent_at END,
         sms_consent_text = CASE WHEN ?3 THEN sms_consent_text END,
         sms_opted_out_at = CASE WHEN ?3 THEN sms_opted_out_at END
       WHERE id = ?4 RETURNING *`
    ).bind(phone, confirmedAt, phone === user.phone ? 1 : 0, user.id).first();
    return json({ ok: true, user: member(saved) });
  } catch (e) {
    if (isTaken(e)) throw new Oops(409, 'That number is on another account.');
    throw e;
  }
}

// New password for whoever is logged in; logs out every other device.
export async function setPassword({ request, env, body }) {
  const user = await needUser(request, env);
  const hash = await hashPassword(cleanPassword(body.password));
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').bind(hash, user.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user.id, user.token_hash),
  ]);
  return json({ ok: true });
}

// Leaving for good: the account, its number, liked songs, logins and texted codes. A record
// that a number texted STOP stays (subscribers), so nobody texts it again by mistake.
export async function leave({ request, env, body }) {
  const user = await needUser(request, env);
  if (isAdmin(user)) throw new Oops(409, 'House accounts are closed by hand. Ask another admin.');
  const key = `leave:${user.id}`;
  if (await countSince(env, key, 900) >= FAILS_PER_15_MIN) throw new Oops(429, 'Too many wrong tries. Wait 15 minutes.');
  if (!(await checkPassword(String(body.password || ''), user.pass_hash))) {
    await note(env, key);
    throw new Oops(401, 'Wrong password.');
  }
  await env.DB.batch([
    env.DB.prepare('UPDATE dispatches SET sent_by = NULL WHERE sent_by = ?').bind(user.id),
    env.DB.prepare('DELETE FROM codes WHERE phone = ?').bind(user.phone),
    env.DB.prepare('DELETE FROM subscribers WHERE phone = ? AND opted_out_at IS NULL').bind(user.phone),
    env.DB.prepare('DELETE FROM likes WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
  ]);
  return endSession(request, env, { ok: true });
}
