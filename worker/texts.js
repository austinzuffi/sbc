// Twilio: sending a text, the texted codes (sign-up, login, a new number), and what people
// text to the club number.

import { ipOf, isLocal, json, now, Oops, US_PHONE } from './lib.js';
import { hashCode, newCode, same } from './crypto.js';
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

export async function sendText(env, to, body) {
  if (isLocal(env)) { console.log(`[dev] text to ${to}: ${body}`); return; }
  if (!twilioReady(env)) throw new Error('Twilio is not set up');
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: 'POST',
    headers: { authorization: `Basic ${btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`)}` },
    body: new URLSearchParams({ To: to, MessagingServiceSid: env.TWILIO_MESSAGING_SERVICE_SID, Body: body }),
  });
  if (res.ok) return;
  const reply = await res.text();
  const err = new Error(`Twilio ${res.status}: ${reply.slice(0, 300)}`);
  try { err.twilioCode = JSON.parse(reply).code; } catch { /* not JSON */ }
  throw err;
}

// The texts switch on the folio. On records consent the same way the sign-up box does (time +
// the wording shown); off stops dispatch texts. Codes still go to the number.
export async function setTexts({ request, env, body }) {
  const user = await needUser(request, env);
  const on = body.on === true;
  if (on && !user.phone) throw new Oops(409, 'Add your mobile number first.');
  await (on
    ? env.DB.prepare('UPDATE users SET sms_consent_at = ?, sms_consent_text = ?, sms_opted_out_at = NULL WHERE id = ?').bind(now(), CONSENT_TEXT, user.id)
    : env.DB.prepare('UPDATE users SET sms_opted_out_at = ? WHERE id = ?').bind(now(), user.id)
  ).run();
  return json({ ok: true, texts: on });
}

// ---- texted codes ----

const CODE_MINUTES = 10;
const CODE_TRIES = 5;
const CODES_PER_PHONE_HOUR = 3;
const CODES_PER_IP_HOUR = 5;
const EXPIRED = 'That code has expired. Ask for a new one.';

// purpose: join | login | phone. payload: what to do once the code comes back.
export async function sendCode(request, env, purpose, phone, payload) {
  const ip = ipOf(request);
  const t = now();
  const counts = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM codes WHERE phone = ?1 AND created_at > ?3) AS phone,
       (SELECT COUNT(*) FROM codes WHERE ip = ?2 AND created_at > ?3) AS ip,
       (SELECT COUNT(*) FROM codes WHERE created_at > ?4) AS day`
  ).bind(phone, ip, t - 3600, t - 86400).first();
  if (counts.phone >= CODES_PER_PHONE_HOUR || counts.ip >= CODES_PER_IP_HOUR) {
    throw new Oops(429, 'Too many codes. Wait an hour and try again.');
  }
  if (counts.day >= Number(env.DAILY_CODE_CAP || 40)) {
    console.warn('daily code cap reached');
    throw new Oops(429, 'The club has sent all its codes for today. Try again tomorrow.');
  }

  const code = newCode();
  const row = await env.DB.prepare(
    `INSERT INTO codes (purpose, phone, ip, code_hash, payload, expires_at, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) RETURNING id`
  ).bind(purpose, phone, ip, await hashCode(code, phone, t), JSON.stringify(payload), t + CODE_MINUTES * 60, t).first();

  try {
    await sendText(env, phone, `Soft Boys Club: your code is ${code}. It expires in ${CODE_MINUTES} minutes. Don't share it with anyone.`);
  } catch (e) {
    console.error('text failed', e.message);
    await env.DB.prepare('UPDATE codes SET used_at = ? WHERE id = ?').bind(t, row.id).run();
    throw new Oops(502, "Couldn't text that number. Check it and try again.");
  }
  return { ok: true, id: row.id, ...(isLocal(env) && { devCode: code }) };
}

// Check a code; on success mark it used and return { phone, ...payload }. userId: only that
// member's own code will do.
export async function useCode(env, purpose, { id, code }, userId) {
  const row = await env.DB.prepare('SELECT * FROM codes WHERE id = ? AND purpose = ?').bind(Number(id) || 0, purpose).first();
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
//   JOIN / START  -> on the texts-only list (and texts back on for a member with that number)
//   STOP          -> off everywhere
// Anything else is ignored. Every request must carry Twilio's signature.

const STOP_WORDS = ['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'REVOKE', 'OPTOUT'];
const START_WORDS = ['JOIN', 'START', 'UNSTOP', 'YES'];

// A number that texted STOP: off the list everywhere.
export const stopStatements = (env, phone, t) => ['subscribers SET opted_out_at', 'users SET sms_opted_out_at'].map((set) =>
  env.DB.prepare(`UPDATE ${set} = ?1 WHERE phone = ?2 AND ${set.split(' ').pop()} IS NULL`).bind(t, phone));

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
    const said = START_WORDS.includes(word) ? word : 'START';
    const consent = `Texted ${said} to the club number`;
    // Twilio sends its opt-in welcome only to a number coming back after STOP. Everyone
    // else (first JOIN, or JOIN again while on the list) gets the welcome from us.
    const before = await env.DB.prepare('SELECT opted_out_at FROM subscribers WHERE phone = ?').bind(from).first();
    const twilioWelcomes = !!(before && before.opted_out_at);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO subscribers (phone, joined_at, consent_at, consent_text) VALUES (?1, ?2, ?2, ?3)
         ON CONFLICT(phone) DO UPDATE SET consent_at = ?2, consent_text = ?3, opted_out_at = NULL`
      ).bind(from, t, consent),
      // A member with this number: texting from it confirms it, and turns their texts on.
      env.DB.prepare(
        `UPDATE users SET phone_confirmed = COALESCE(phone_confirmed, ?1), sms_consent_at = ?1,
           sms_consent_text = ?2, sms_opted_out_at = NULL WHERE phone = ?3`
      ).bind(t, consent, from),
    ]);
    console.log(`sms in: ${said} from …${from.slice(-4)}${twilioWelcomes ? '' : ', welcomed'}`);
    if (!twilioWelcomes) return twiml(env.JOIN_WELCOME);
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
