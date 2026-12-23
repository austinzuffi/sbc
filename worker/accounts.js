// Members: the door (sign-up), login, password, mobile number, and leaving.

import {
  cleanPassword, cleanPhone, cleanUsername, count, countSince, isTaken, isUsername, json, needDoorOpen,
  needHuman, note, now, doorOpen, Oops, placeOf, uncount,
} from './lib.js';
import { checkPassword, DUMMY_HASH, hashPassword } from './crypto.js';
import { currentUser, endSession, isAdmin, needPassword, needUser, passwordNeeded, startSession } from './session.js';
import { CONSENT_TEXT, sendCode, textsLive, useCode } from './texts.js';

const JOINS_PER_IP_HOUR = 5;
// Wrong passwords per 15 minutes: for one name from one address, from one address, and for one
// name from everywhere. The last is high, so a stranger's guesses don't soon lock the member out.
const FAILS = 10;
const FAILS_PER_IP = 30;
const FAILS_PER_NAME = 50;
const PHONES_PER_HOUR = 5;

// What every page asks first: is the door open, the bot check key, and who's logged in.
export async function status({ request, env }) {
  const user = await currentUser(request, env);
  return json({
    open: doorOpen(env),
    textsLive: textsLive(env),
    turnstileSiteKey: env.TURNSTILE_SITE_KEY || null,
    user: user && { ...member(user), dispatcher: isAdmin(user), grabber: isAdmin(user), passwordNeeded: passwordNeeded(user) },
  });
}

// What a member's own page (the folio) shows about them. textsWaiting: they want the texts, which
// start once the number is confirmed.
const wantsTexts = (u) => !!u.phone && !!u.sms_consent_at && !u.sms_opted_out_at;
const member = (u) => ({
  username: u.username,
  role: u.role,
  number: u.id,
  joined: u.created_at,
  phoneEnds: u.phone ? u.phone.slice(-4) : null,
  phoneConfirmed: !!u.phone_confirmed,
  texts: wantsTexts(u) && !!u.phone_confirmed,
  textsWaiting: wantsTexts(u) && !u.phone_confirmed,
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
  const from = joinsFrom(request);
  const tooMany = 'Too many sign-ups from here. Try again in an hour.';
  if (await countSince(env, from, 3600) >= JOINS_PER_IP_HOUR) throw new Oops(429, tooMany);
  await needHuman(request, env, body.turnstile);

  // Only the name: that a number has an account is said by makeAccount, after the code or the
  // count. Asked here, it would give members' numbers away.
  const taken = await env.DB.prepare('SELECT 1 FROM users WHERE username = ?').bind(username).first();
  if (taken) throw new Oops(409, 'That username is taken.');

  const account = { username, pass_hash: await hashPassword(password), consent };
  if (phone && textsLive(env)) return json(await sendCode(request, env, 'join', phone, account));
  if (!(await count(env, { [from]: JOINS_PER_IP_HOUR }, 3600))) throw new Oops(429, tooMany);
  return makeAccount(env, { ...account, phone }, null);
}

const joinsFrom = (request) => `join:${placeOf(request)}`;

// Step 2 of joining: the right code creates the account and logs in.
export async function joinConfirm({ request, env, body }) {
  needDoorOpen(env);
  const account = await useCode(env, 'join', body);
  await note(env, joinsFrom(request));
  return makeAccount(env, account, now());
}

// A code proved whose number this is: take it off any account that only typed it in.
const freeNumber = (env, phone, userId = 0) => env.DB.prepare(
  `UPDATE users SET phone = NULL, sms_consent_at = NULL, sms_consent_text = NULL, sms_opted_out_at = NULL
   WHERE phone = ? AND phone_confirmed IS NULL AND id != ?`
).bind(phone, userId);

// Somebody who had texted JOIN from it is on the texts already: the account says so too.
const JOINED_BY_TEXT = (column) => `(SELECT ${column} FROM subscribers WHERE phone = ?3 AND opted_out_at IS NULL AND ?4 IS NOT NULL)`;

async function makeAccount(env, { username, pass_hash, phone, consent }, confirmedAt) {
  const t = now();
  try {
    const insert = env.DB.prepare(
      `INSERT INTO users (username, pass_hash, phone, phone_confirmed, sms_consent_at, sms_consent_text, created_at)
       VALUES (?1, ?2, ?3, ?4, COALESCE(?5, ${JOINED_BY_TEXT('consent_at')}), COALESCE(?6, ${JOINED_BY_TEXT('consent_text')}), ?7)
       RETURNING id`
    ).bind(username, pass_hash, phone, confirmedAt, consent ? t : null, consent ? CONSENT_TEXT : null, t);
    const done = await env.DB.batch(confirmedAt ? [
      freeNumber(env, phone),
      insert,
      // the codes texted on the way in are this member's now (leave() forgets them)
      env.DB.prepare('UPDATE codes SET user_id = (SELECT id FROM users WHERE phone = ?1) WHERE phone = ?1 AND user_id IS NULL').bind(phone),
    ] : [insert]);
    const { id } = done[confirmedAt ? 1 : 0].results[0];
    return startSession(env, id, { ok: true, username, joined: true });
  } catch (e) {
    if (isTaken(e) && /users\.phone/.test(e.message)) throw new Oops(409, 'That number already has an account. Log in, or leave the number off.');
    if (isTaken(e)) throw new Oops(409, 'Someone just took that username or number. Start again with another.');
    throw e;
  }
}

// ---- logging in ----

const typedName = (body) => String(body.username || '').trim().toLowerCase();

export async function login({ request, env, body }) {
  const username = typedName(body);
  const place = placeOf(request);
  // The Monday email lists the names tried. What can't be one stays out of it: it could be
  // anything, a password typed in the wrong box say.
  const name = isUsername(username) ? username : '(not a username)';
  const tried = await count(env, { [`try:${place} ${name}`]: FAILS, [`ip:${place}`]: FAILS_PER_IP, [`login:${name}`]: FAILS_PER_NAME }, 900);
  if (!tried) {
    throw new Oops(429, `Too many wrong tries. Wait 15 minutes${textsLive(env) ? ', or use "text me a code"' : ''}.`);
  }
  const user = await env.DB.prepare('SELECT id, pass_hash FROM users WHERE username = ?').bind(username).first();
  const ok = await checkPassword(String(body.password || ''), user ? user.pass_hash : DUMMY_HASH);
  if (!user || !ok) throw new Oops(401, 'Wrong username or password.');
  await uncount(env, tried);
  return startSession(env, user.id, { ok: true, username }, { passHash: user.pass_hash });
}

// "Text me a code instead" (also the way back in after a forgotten password).
export async function loginCode({ request, env, body }) {
  needDoorOpen(env);
  if (!textsLive(env)) throw new Oops(503, "Texted codes aren't on yet. Log in with your password.");
  await needHuman(request, env, body.turnstile);
  const user = await env.DB.prepare('SELECT id, phone, phone_confirmed FROM users WHERE username = ?').bind(typedName(body)).first();
  if (!user) throw new Oops(404, 'No member by that username.');
  if (!user.phone) throw new Oops(409, 'No mobile number on that account. Log in with your password.');
  // Unconfirmed, it may be a typo: somebody else's phone.
  if (!user.phone_confirmed) throw new Oops(409, 'The number on that account was never confirmed. Log in with your password, then confirm it in your folio.');
  const sent = await sendCode(request, env, 'login', user.phone, { user_id: user.id });
  // Only the last 4 digits: the username alone shouldn't reveal someone's number.
  return json({ ...sent, phone: `(•••) •••-${user.phone.slice(-4)}` });
}

export async function loginCodeConfirm({ env, body }) {
  needDoorOpen(env);
  const { user_id, phone } = await useCode(env, 'login', body);
  // Only while it's still that account's phone: the number may have been changed since, or the
  // member left and the id gone to somebody new.
  const user = await env.DB.prepare('SELECT username, pass_hash FROM users WHERE id = ? AND phone = ? AND phone_confirmed IS NOT NULL')
    .bind(user_id, phone).first();
  if (!user) throw new Oops(410, 'That code has expired. Ask for a new one.');
  return startSession(env, user_id, { ok: true, username: user.username }, { passHash: user.pass_hash, codeAt: now() });
}

export const logout = ({ request, env }) => endSession(request, env, { ok: true });

// ---- the folio's switches ----

// Add or change the mobile number. With texts live a code confirms it first (setPhoneConfirm);
// without, it's saved unconfirmed. Whether a number is on another account is only said to whoever
// has the phone, or a few times an hour: asked freely, it would give members' numbers away.
export async function setPhone({ request, env, body }) {
  const user = await needUser(request, env);
  const phone = cleanPhone(body.phone);
  if (passwordNeeded(user)) await needPassword(env, user, body.current);
  if (phone === user.phone && (user.phone_confirmed || !textsLive(env))) return json({ ok: true, user: member(user) });
  if (textsLive(env)) {
    await needHuman(request, env, body.turnstile);
    return json(await sendCode(request, env, 'phone', phone, { user_id: user.id }));
  }
  if (!(await count(env, { [`phone:${user.id}`]: PHONES_PER_HOUR }, 3600))) throw new Oops(429, 'Too many tries. Wait an hour and try again.');
  return savePhone(env, user, phone, null);
}

export async function setPhoneConfirm({ request, env, body }) {
  const user = await needUser(request, env);
  const { phone } = await useCode(env, 'phone', body, user.id);
  return savePhone(env, user, phone, now());
}

// A new number drops the texts opt-in: that was agreed for the old one, which comes off the
// texts-only list and the dispatches still going out too.
async function savePhone(env, user, phone, confirmedAt) {
  const same = phone === user.phone;
  const update = env.DB.prepare(
    `UPDATE users SET phone = ?3, phone_confirmed = ?4,
       sms_consent_at = COALESCE(CASE WHEN ?1 THEN sms_consent_at END, ${JOINED_BY_TEXT('consent_at')}),
       sms_consent_text = COALESCE(CASE WHEN ?1 THEN sms_consent_text END, ${JOINED_BY_TEXT('consent_text')}),
       sms_opted_out_at = CASE WHEN ?1 THEN sms_opted_out_at END
     WHERE id = ?2 RETURNING *`
  ).bind(same ? 1 : 0, user.id, phone, confirmedAt);
  try {
    const done = await env.DB.batch([
      ...(confirmedAt ? [freeNumber(env, phone, user.id)] : []),
      ...(!same && user.phone_confirmed ? offTheTexts(env, user.phone) : []),
      update,
    ]);
    return json({ ok: true, user: member(done.at(-1).results[0]) });
  } catch (e) {
    if (isTaken(e)) throw new Oops(409, 'That number is on another account.');
    throw e;
  }
}

// Off the texts-only list and the dispatches; the record of a STOP stays.
const offTheTexts = (env, phone) => [
  env.DB.prepare('DELETE FROM subscribers WHERE phone = ? AND opted_out_at IS NULL').bind(phone),
  env.DB.prepare('DELETE FROM dispatch_texts WHERE phone = ?').bind(phone),
];

// New password for whoever is logged in; logs out every other device, and a login code already
// texted is no good any more.
export async function setPassword({ request, env, body }) {
  const user = await needUser(request, env);
  const password = cleanPassword(body.password);
  if (passwordNeeded(user)) await needPassword(env, user, body.current);
  const hash = await hashPassword(password);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').bind(hash, user.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user.id, user.token_hash),
    env.DB.prepare('UPDATE sessions SET code_at = NULL WHERE user_id = ?').bind(user.id),
    env.DB.prepare("UPDATE codes SET used_at = ? WHERE user_id = ? AND purpose = 'login' AND used_at IS NULL").bind(now(), user.id),
  ]);
  return json({ ok: true });
}

// Leaving for good: the account, its number, liked songs, logins, wrong passwords and texted codes.
// Of the codes, blank rows are left with the number's hash, which the texting limits count
// (tidy.js drops them). A record that a number
// texted STOP stays (subscribers), so nobody texts it again by mistake.
export async function leave({ request, env, body }) {
  const user = await needUser(request, env);
  if (isAdmin(user)) throw new Oops(409, 'House accounts are closed by hand. Ask another admin.');
  await needPassword(env, user, body.password);
  await env.DB.batch([
    env.DB.prepare('UPDATE dispatches SET sent_by = NULL WHERE sent_by = ?').bind(user.id),
    env.DB.prepare(
      `UPDATE codes SET phone = 'gone', code_hash = '', payload = NULL, user_id = NULL, used_at = COALESCE(used_at, ?1)
       WHERE user_id = ?2 OR (phone = ?3 AND ?4 IS NOT NULL)`
    ).bind(now(), user.id, user.phone, user.phone_confirmed),
    ...(user.phone_confirmed ? offTheTexts(env, user.phone) : []),
    // the name, as login() counts it (substr: _ would match anything in LIKE)
    env.DB.prepare("DELETE FROM failures WHERE key = 'login:' || ?1 OR (key LIKE 'try:%' AND substr(key, -length(?1) - 1) = ' ' || ?1)").bind(user.username),
    env.DB.prepare('DELETE FROM likes WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
  ]);
  return endSession(request, env, { ok: true });
}
