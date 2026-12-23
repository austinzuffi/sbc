// Twilio: sending a text, the texted codes (sign-up, login, a new number), and what people
// text to the club number.

import { isLocal, json, now, Oops, placeOf, US_PHONE } from './lib.js';
import { hashCode, hmac, newCode, newToken, same } from './crypto.js';
import { needUser } from './session.js';

// Must match the checkbox wording on public/join/ and public/vip/: it's what the member agreed to.
export const CONSENT_TEXT =
  'Optional: text me Soft Boys Club news, events and when the radio goes live. I agree to ' +
  'receive recurring texts from Soft Boys Club at this number. Message frequency varies ' +
  '(usually a few a month). Msg & data rates may apply. Reply STOP to stop, HELP for help. ' +
  'Not required to join. See our privacy policy and texting terms.';

const twilioReady = (env) => !!(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_MESSAGING_SERVICE_SID);

// Locally nothing is really texted (the code comes back in the reply); TEXTS_OFF=1 tries the
// site without texts.
export const textsLive = (env) => (isLocal(env) && env.TEXTS_OFF !== '1') || twilioReady(env);

// Throws when it didn't go. refused: Twilio said no; without it (no answer in time, a dropped
// connection) the text may have gone out all the same.
const ANSWER_MS = 15000;
export async function sendText(env, to, body) {
  if (isLocal(env)) { console.log(`[dev] text to ${to}: ${body}`); return; }
  if (!twilioReady(env)) throw new Error('Twilio is not set up');
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: 'POST',
    headers: { authorization: `Basic ${btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`)}` },
    body: new URLSearchParams({ To: to, MessagingServiceSid: env.TWILIO_MESSAGING_SERVICE_SID, Body: body }),
    signal: AbortSignal.timeout(ANSWER_MS),
  });
  if (res.ok) return;
  // Only its status and code: Twilio's own words can quote the whole number, and this is logged.
  const { code } = await res.json().catch(() => ({}));
  throw Object.assign(new Error(`Twilio ${res.status}${code ? `, code ${Number(code)}` : ''}`), { refused: true, twilioCode: code });
}

// The texts switch on the folio. On records consent the same way the sign-up box does (time +
// the wording shown); off stops dispatch texts. Codes still go to the number. After a texted
// STOP only a texted START helps: Twilio blocks the number until then.
export async function setTexts({ request, env, body }) {
  const user = await needUser(request, env);
  const on = body.on === true;
  if (on && !user.phone) throw new Oops(409, 'Add your mobile number first.');
  if (on && await hasStopped(env, user.phone)) throw new Oops(409, STOPPED.phone);
  await (on
    ? env.DB.prepare('UPDATE users SET sms_consent_at = ?, sms_consent_text = ?, sms_opted_out_at = NULL WHERE id = ?').bind(now(), CONSENT_TEXT, user.id)
    : env.DB.prepare('UPDATE users SET sms_opted_out_at = ? WHERE id = ?').bind(now(), user.id)
  ).run();
  return json({ ok: true, texts: on && !!user.phone_confirmed, textsWaiting: on && !user.phone_confirmed });
}

// ---- texted codes ----

const CODE_MINUTES = 10;
const CODE_TRIES = 5;
const EXPIRED = 'That code has expired. Ask for a new one.';

// Most codes an hour and a day. The answer is the same for any number, a member's or not.
const HOUR = 3600;
const DAY = 86400;
const LIMITS = (env, purpose) => [
  // To one number. Login codes are counted apart from the rest: signing up or changing numbers
  // with a member's number can't use up the codes they log in with.
  ...(purpose === 'login'
    ? [["phone_key = ?1 AND purpose = 'login'", HOUR, 3], ["phone_key = ?1 AND purpose = 'login'", DAY, 6],
      // nor can a stranger at one address who asks for those
      ["phone_key = ?1 AND purpose = 'login' AND ip = ?2", HOUR, 2], ["phone_key = ?1 AND purpose = 'login' AND ip = ?2", DAY, 4]]
    : [["phone_key = ?1 AND purpose != 'login'", HOUR, 3], ["phone_key = ?1 AND purpose != 'login'", DAY, 4]]),
  // to one number from one address, and from one address in all
  ['phone_key = ?1 AND ip = ?2', HOUR, 3], ['phone_key = ?1 AND ip = ?2', DAY, 6],
  ['ip = ?2', HOUR, 5], ['ip = ?2', DAY, 8],
  // one member can't text a string of other people's numbers
  ...(purpose === 'phone' ? [["purpose = 'phone' AND user_id = ?3", HOUR, 3], ["purpose = 'phone' AND user_id = ?3", DAY, 5]] : []),
  // the whole club
  ["phone != 'stopped'", DAY, Number(env.DAILY_CODE_CAP || 40), 'club'],
];

// A number the limits can still count once the number itself is forgotten (a member left). With
// a secret in it, because a plain hash of a phone number can be guessed.
const phoneKey = (env, phone) => hmac(env.TWILIO_AUTH_TOKEN || 'local', `phone:${phone}`);

// purpose: join | login | phone. payload: what to do once the code comes back.
export async function sendCode(request, env, purpose, phone, payload) {
  const t = now();
  const limits = LIMITS(env, purpose);
  const room = limits.map(([which, seconds, most]) => `(SELECT COUNT(*) FROM codes WHERE ${which} AND created_at > ${t - seconds}) < ${most}`);
  const who = [await phoneKey(env, phone), placeOf(request), payload.user_id ?? null];
  const code = newCode();
  // The limits are checked in the insert itself, so requests sent all at once can't get past them.
  const row = await env.DB.prepare(
    `INSERT INTO codes (phone_key, ip, user_id, purpose, code_hash, payload, expires_at, created_at, token, phone)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10 WHERE ${room.join(' AND ')} RETURNING id, token`
  ).bind(...who, purpose, await hashCode(code, phone, t), JSON.stringify(payload), t + CODE_MINUTES * 60, t, newToken(), phone).first();
  if (!row) {
    const left = await env.DB.prepare(`SELECT ?3 AS member, ${room.map((sql, i) => `${sql} AS r${i}`).join(', ')}`).bind(...who).first();
    const [, seconds, , club] = limits.find((_, i) => !left[`r${i}`]) || limits[0];
    if (club) {
      console.warn('daily code cap reached');
      throw new Oops(429, 'The club has sent all its codes for today. Try again tomorrow.');
    }
    throw new Oops(429, seconds === HOUR ? 'Too many codes. Wait an hour and try again.' : 'Too many codes for today. Try again tomorrow.');
  }

  let stopped = await hasStopped(env, phone);
  if (!stopped) {
    try {
      await sendText(env, phone, `Soft Boys Club: your code is ${code}. It expires in ${CODE_MINUTES} minutes. Don't share it with anyone.`);
    } catch (e) {
      console.error('text failed', e.message);
      stopped = e.twilioCode === TWILIO_UNSUBSCRIBED;
      if (!stopped) {
        await env.DB.prepare('UPDATE codes SET used_at = ? WHERE id = ?').bind(t, row.id).run();
        throw new Oops(502, "Couldn't text that number. Check it and try again.");
      }
    }
  }
  if (stopped) {
    // Nothing went out, so it doesn't count for the number or the club, only for who asked.
    await env.DB.batch([
      env.DB.prepare("UPDATE codes SET phone = 'stopped', phone_key = NULL, payload = NULL, used_at = ? WHERE id = ?").bind(t, row.id),
      ...stopStatements(env, phone, t),
    ]);
    throw new Oops(409, STOPPED[purpose]);
  }
  return { ok: true, id: row.token, ...(isLocal(env) && { devCode: code }) };
}

const STOPPED = {
  join: 'Texts are stopped for that number. Text START to the club number first, or leave the number off.',
  login: 'Texts are stopped for your number. Text START to the club number first, or log in with your password.',
  phone: 'Texts are stopped for that number. Text START to the club number first.',
};

// Check a code; on success mark it used and return { phone, ...payload }. id: the token only the
// browser that asked was given. userId: only that member's own code will do.
export async function useCode(env, purpose, { id, code }, userId) {
  const row = await env.DB.prepare('SELECT * FROM codes WHERE token = ? AND purpose = ?').bind(String(id || ''), purpose).first();
  const t = now();
  if (!row || row.used_at || row.expires_at < t || !row.payload) throw new Oops(410, EXPIRED);
  const payload = JSON.parse(row.payload);
  if (userId !== undefined && payload.user_id !== userId) throw new Oops(410, EXPIRED);

  // Counted before it's checked, and only while tries are left, so guesses sent all at once
  // can't get more than CODE_TRIES between them.
  const tried = await env.DB.prepare('UPDATE codes SET attempts = attempts + 1 WHERE id = ? AND attempts < ? RETURNING attempts')
    .bind(row.id, CODE_TRIES).first();
  if (!tried) throw new Oops(429, 'Too many tries. Ask for a new code.');
  if (!same(await hashCode(String(code || '').replace(/\D/g, ''), row.phone, row.created_at), row.code_hash)) {
    const left = CODE_TRIES - tried.attempts;
    throw new Oops(401, left > 0 ? `Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Wrong code. Ask for a new one.');
  }
  // Only one request can use it, even if two arrive at once.
  const used = await env.DB.prepare('UPDATE codes SET used_at = ? WHERE id = ? AND used_at IS NULL').bind(t, row.id).run();
  if (!used.meta.changes) throw new Oops(410, 'That code was already used.');
  return { ...payload, phone: row.phone };
}

// ---- texts in: JOIN / STOP / START to the club number ----
//
// Twilio's Messaging Service posts every incoming text here (its "incoming messages"
// webhook: https://softboys.club/api/sms). Twilio itself answers the keywords (Advanced
// Opt-Out: the JOIN welcome, STOP, HELP); this keeps the list in step:
//   JOIN / START  -> on the texts-only list (and texts back on for the member with that number)
//   STOP          -> off everywhere
// Anything else is ignored. Every request must carry Twilio's signature.

const STOP_WORDS = ['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'REVOKE', 'OPTOUT'];
const START_WORDS = ['JOIN', 'START', 'UNSTOP'];   // not YES: people answer a dispatch with it

// A number that texted STOP: off the list everywhere. The record is the subscribers row, made
// if there's none, so it outlasts the account; the folio's own switch never sets opted_out_at.
export const TWILIO_UNSUBSCRIBED = 21610;   // Twilio's word for it, when we missed the STOP
export const stopStatements = (env, phone, t) => [
  env.DB.prepare(
    `INSERT INTO subscribers (phone, joined_at, consent_at, consent_text, opted_out_at) VALUES (?1, ?2, 0, 'Texted STOP, never JOIN', ?2)
     ON CONFLICT(phone) DO UPDATE SET opted_out_at = COALESCE(opted_out_at, ?2)`
  ).bind(phone, t),
  env.DB.prepare('UPDATE users SET sms_opted_out_at = ? WHERE phone = ? AND phone_confirmed IS NOT NULL AND sms_opted_out_at IS NULL').bind(t, phone),
];
const hasStopped = async (env, phone) =>
  !!(await env.DB.prepare('SELECT 1 FROM subscribers WHERE phone = ? AND opted_out_at IS NOT NULL').bind(phone).first());

// Our answer to Twilio: nothing, or one text back (a <Message>).
const xmlText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const twiml = (reply = '') =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${reply && `<Message>${xmlText(reply)}</Message>`}</Response>`,
    { headers: { 'content-type': 'text/xml' } });
const forbidden = () => new Response('Forbidden', { status: 403, headers: { 'content-type': 'text/plain' } });

export async function smsIn(request, env) {
  const raw = await request.text();
  if (raw.length > 8000) return forbidden();
  const params = new URLSearchParams(raw);
  if (!(await twilioSigned(request, env, params))) {
    console.warn('sms in: bad signature', isLocal(env) ? `(signed URL: ${request.url}, token ${env.TWILIO_AUTH_TOKEN ? 'set' : 'missing'})` : '');
    return forbidden();
  }

  const from = params.get('From') || '';
  if (!US_PHONE.test(from)) return twiml();
  // Advanced Opt-Out names the keyword (STOP / START / HELP); else read the text itself.
  const type = (params.get('OptOutType') || '').toUpperCase();
  const word = (params.get('Body') || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
  const says = (name, words) => type === name || (!type && words.includes(word));
  const t = now();

  if (says('STOP', STOP_WORDS)) {
    await env.DB.batch(stopStatements(env, from, t));
    console.log(`sms in: STOP from …${from.slice(-4)}`);
  } else if (says('START', START_WORDS)) {
    const before = await env.DB.prepare('SELECT consent_at, opted_out_at FROM subscribers WHERE phone = ?').bind(from).first();
    const back = !!(before && before.opted_out_at);
    // Twilio may count YES as its START: only for someone coming back after STOP is it one.
    if (word === 'YES' && !back) return twiml();
    const said = START_WORDS.includes(word) ? word : 'START';
    const consent = `Texted ${said} to the club number`;
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO subscribers (phone, joined_at, consent_at, consent_text) VALUES (?1, ?2, ?2, ?3)
         ON CONFLICT(phone) DO UPDATE SET consent_at = ?2, consent_text = ?3, opted_out_at = NULL`
      ).bind(from, t, consent),
      // The member whose number this is: their texts are on. An unconfirmed number stays so: this
      // shows whose phone it is, not whose account.
      env.DB.prepare(
        `UPDATE users SET sms_consent_at = ?1, sms_consent_text = ?2, sms_opted_out_at = NULL
         WHERE phone = ?3 AND phone_confirmed IS NOT NULL`
      ).bind(t, consent, from),
    ]);
    // The welcome is for someone new. Twilio sends its own to a number coming back after STOP,
    // and JOIN again soon after needs none.
    const welcome = !back && !(before && before.consent_at > t - DAY);
    console.log(`sms in: ${said} from …${from.slice(-4)}${welcome ? ', welcomed' : ''}`);
    if (welcome) return twiml(env.JOIN_WELCOME);
  }
  return twiml();
}

// Twilio's request signature: HMAC-SHA1 (auth token) over the URL plus every posted
// field, sorted by name, as name+value; base64; sent as X-Twilio-Signature.
async function twilioSigned(request, env, params) {
  const given = request.headers.get('x-twilio-signature') || '';
  if (!env.TWILIO_AUTH_TOKEN || !given) return false;
  let data = request.url;
  for (const k of [...new Set(params.keys())].sort()) for (const v of params.getAll(k)) data += k + v;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(env.TWILIO_AUTH_TOKEN), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
  return same(btoa(String.fromCharCode(...mac)), given);
}
