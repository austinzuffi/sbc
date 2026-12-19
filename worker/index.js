// Backstage accounts: the door (sign-up), login, logout, and pioneer.softboys.club behind
// the login (worker/pioneer.js). Every request runs this Worker first (run_worker_first):
// pioneer's host goes to the gate, /api/* to the routes below, the rest to the static
// front page.
//
// Plan: docs/backstage-plan.md in the private softboys-club repo.
//
// Settings (wrangler.jsonc vars, or .dev.vars locally):
//   DOOR_OPEN = "1"         sign-up works (off: closed). Texted codes also need the Twilio
//                           secrets (textsLive): without them, numbers are saved unconfirmed
//   TURNSTILE_SITE_KEY      the bot check's public key
//   DAILY_CODE_CAP          most codes texted per 24 h, whole site (default 40)
//   LOCAL = "1"             .dev.vars only: localhost may post, host-only cookie, and
//                           nothing is texted: the code comes back in the reply
//   PIONEER_ORIGIN          local only: where the pioneer gate fetches from
// Secrets (npx wrangler secret put NAME): ALERT_TO (admin mail, worker/alerts.js),
//   TURNSTILE_SECRET, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_MESSAGING_SERVICE_SID,
//   BACKSTAGE_KEY (the header Whatbox's nginx lets through without its password box)

import { pioneer } from './pioneer.js';
import { reportError, sendWeekly } from './alerts.js';
import { watchStations } from './watch.js';
import { queueGrab, recentGrabs } from './grab.js';

const WEEKLY_CRON = '0 15 * * 1';   // Mondays 15:00 UTC; must match wrangler.jsonc
import { hashPassword, checkPassword, DUMMY_HASH, sha256, newToken, newCode, hashCode, same, makePass } from './crypto.js';

const SESSION_DAYS = 90;
const CAST_PASS_HOURS = 24;   // how long a TV can play pioneer after the member last cast
const JOINS_PER_IP_HOUR = 5;
const CODE_MINUTES = 10;
const CODE_TRIES = 5;
const CODES_PER_PHONE_HOUR = 3;
const CODES_PER_IP_HOUR = 5;
const FAILS_PER_15_MIN = 10;
const COOKIE = 'sbc_session';

// Must match the checkbox wording on public/join/index.html: it's what the member agreed to.
const CONSENT_TEXT =
  'Optional: text me Soft Boys Club news, events and when the radio goes live. I agree to ' +
  'receive recurring texts from Soft Boys Club at this number. Message frequency varies ' +
  '(usually a few a month). Msg & data rates may apply. Reply STOP to stop, HELP for help. ' +
  'Not required to join. See our privacy policy and texting terms.';

const ORIGINS = [
  'https://softboys.club', 'https://www.softboys.club', 'https://pioneer.softboys.club',
  'https://vip.softboys.club',
];

class Oops extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const now = () => Math.floor(Date.now() / 1000);

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });

export default {
  // Anything that breaks unexpectedly is mailed to the admin (worker/alerts.js).
  async fetch(request, env, ctx) {
    try {
      return await handle(request, env, ctx);
    } catch (e) {
      console.error(e.stack || e);
      ctx.waitUntil(reportError(env, e, request));
      return new Response('Something went wrong. Try again in a minute.', { status: 500 });
    }
  },

  // Crons in wrangler.jsonc: the Monday email, and the station watch every 5 minutes.
  async scheduled(event, env, ctx) {
    const job = event.cron === WEEKLY_CRON ? sendWeekly(env) : watchStations(env);
    ctx.waitUntil(job.catch((e) => reportError(env, e, null)));
  },
};

async function handle(request, env, ctx) {
    const url = new URL(request.url);
    // Locally every request arrives as softboys.club; x-test-host: pioneer|vip stands in.
    const testHost = env.LOCAL === '1' && request.headers.get('x-test-host');
    const host = ['pioneer', 'vip'].includes(testHost) ? `${testHost}.softboys.club` : url.hostname;
    const PIONEER = 'pioneer.softboys.club';

    if (!url.pathname.startsWith('/api/')) {
      // The member's folio: vip.softboys.club, logged in only.
      if (host === VIP) return vipFile(request, env, url, url.pathname);
      if (/^\/vip(\/|$)/.test(url.pathname)) {
        // Locally there's no vip.softboys.club: /vip/ stands in, with the same login check.
        if (env.LOCAL !== '1') return Response.redirect(`https://${VIP}/`, 301);
        if (url.pathname === '/vip') return Response.redirect(new URL('/vip/', url), 301);
        return vipFile(request, env, url, url.pathname.slice('/vip'.length));
      }
      if (host === PIONEER) return pioneer(request, env, { currentUser, doorOpen, cookieName: COOKIE });
      return env.ASSETS.fetch(request);
    }
    // Texts to the club number, from Twilio: signed by Twilio, not posted from our pages.
    if (request.method === 'POST' && url.pathname.replace(/\/+$/, '') === '/api/sms') {
      return smsIn(request, env);
    }
    // /api/* answers on every address (softboys.club, pioneer, vip): one login cookie.
    try {
      if (request.method === 'POST') checkOrigin(request, env);
      const route = `${request.method} ${url.pathname.replace(/\/+$/, '')}`;
      const handler = ROUTES[route];
      if (!handler) return json({ error: 'Not found.' }, 404);
      const body = request.method === 'POST' ? await readBody(request) : {};
      return await handler({ request, env, body });
    } catch (e) {
      if (e instanceof Oops) return json({ error: e.message }, e.status);
      console.error(e.stack || e);
      ctx.waitUntil(reportError(env, e, request));
      return json({ error: 'Something went wrong. Try again in a minute.' }, 500);
    }
}

const ROUTES = {
  'GET /api/status': status,
  'POST /api/join': join,
  'POST /api/join/confirm': joinConfirm,
  'POST /api/login': login,
  'POST /api/login/code': loginCode,
  'POST /api/login/code/confirm': loginCodeConfirm,
  'POST /api/password': setPassword,
  'POST /api/logout': logout,
  'POST /api/texts': setTexts,
  'POST /api/phone': setPhone,
  'POST /api/phone/confirm': setPhoneConfirm,
  'GET /api/dispatch': dispatchDesk,
  'POST /api/dispatch': dispatchSend,
  'GET /api/cast-pass': castPass,
  'POST /api/grab': grab,
  'GET /api/grab': grabs,
};

// ---- routes ----

// A pass for the Cast receiver: pioneer addresses the TV can fetch without a login (worker/pioneer.js).
async function castPass({ request, env }) {
  const user = await currentUser(request, env);
  if (!user) throw new Oops(401, 'Log in first.');
  if (!env.BACKSTAGE_KEY) throw new Oops(503, 'Casting pioneer is not set up here.');
  const expires = now() + CAST_PASS_HOURS * 3600;
  const origin = env.LOCAL === '1' ? new URL(request.url).origin : 'https://pioneer.softboys.club';
  return json({ base: `${origin}/c/${await makePass(env.BACKSTAGE_KEY, user.id, expires)}/`, expires });
}

// What the door page needs: is it open, the bot check key, and who's logged in.
async function status({ request, env }) {
  const user = await currentUser(request, env);
  return json({
    open: doorOpen(env),
    textsLive: textsLive(env),
    turnstileSiteKey: env.TURNSTILE_SITE_KEY || null,
    user: user && { ...member(user), dispatcher: canDispatch(env, user), grabber: canGrab(user) },
  });
}

// vip.softboys.club: the member's folio (pages in public/vip/), only for someone
// logged in. Its own files come from public/vip/, the shared ones from the site root.
const VIP = 'vip.softboys.club';
const VIP_FILES = {
  '/': '/vip/',
  '/index.html': '/vip/',
  '/folio.css': '/vip/folio.css',
  '/folio.js': '/vip/folio.js',
  '/door.css': '/door.css',
  // the paper receipt look and the switch between the looks (public/look.js)
  '/door-receipt.css': '/door-receipt.css',
  '/folio-receipt.css': '/vip/folio-receipt.css',
  '/look.js': '/look.js',
  '/favicon-32x32.png': '/favicon-32x32.png',
  // the dispatch desk: admins only (canDispatch)
  '/dispatch/': '/vip/dispatch/',
  '/dispatch/index.html': '/vip/dispatch/',
  '/dispatch/dispatch.js': '/vip/dispatch/dispatch.js',
};

async function vipFile(request, env, url, path) {
  const user = await currentUser(request, env);
  if (!user) {
    const login = env.LOCAL === '1' ? '/join/?login'
      : `https://softboys.club/join/?login&next=${encodeURIComponent(`https://${VIP}/`)}`;
    return Response.redirect(new URL(login, url), 302);
  }
  if (path === '/dispatch' || path.startsWith('/dispatch/')) {
    if (!canDispatch(env, user)) return new Response('Not found.', { status: 404 });
    if (path === '/dispatch') return Response.redirect(new URL(url.pathname + '/', url), 301);
  }
  const asset = VIP_FILES[path];
  if (!asset) return new Response('Not found.', { status: 404 });
  const res = await env.ASSETS.fetch(new Request(new URL(asset, url), request));
  const out = new Response(res.body, res);
  out.headers.set('cache-control', 'private, no-cache');
  return out;
}

// What a member's own page (the folio, vip.softboys.club) shows about them.
function member(u) {
  return {
    username: u.username,
    role: u.role,
    number: u.id,
    joined: u.created_at,
    phoneEnds: u.phone ? String(u.phone).slice(-4) : null,
    phoneConfirmed: !!u.phone_confirmed,
    texts: !!u.phone && !!u.sms_consent_at && !u.sms_opted_out_at,
  };
}

// The texts switch on the member page. On records consent the same way the sign-up box
// does (time + the wording shown); off stops dispatch texts. Codes still go to the number.
async function setTexts({ request, env, body }) {
  const user = await currentUser(request, env);
  if (!user) throw new Oops(401, 'Log in first.');
  const t = now();
  if (body.on === true) {
    if (!user.phone) throw new Oops(409, 'Add your mobile number first.');
    await env.DB.prepare('UPDATE users SET sms_consent_at = ?, sms_consent_text = ?, sms_opted_out_at = NULL WHERE id = ?')
      .bind(t, CONSENT_TEXT, user.id).run();
  } else {
    await env.DB.prepare('UPDATE users SET sms_opted_out_at = ? WHERE id = ?').bind(t, user.id).run();
  }
  return json({ ok: true, texts: body.on === true });
}

// Joining. The number is optional. With texts live, a number gets a code first (joinConfirm
// makes the account); otherwise the account is made right away, the number unconfirmed.
async function join({ request, env, body }) {
  needDoorOpen(env);
  const username = cleanUsername(body.username);
  const password = cleanPassword(body.password);
  const phone = String(body.phone || '').trim() ? cleanPhone(body.phone) : null;
  const consent = body.smsConsent === true;
  if (consent && !phone) throw new Oops(400, 'Add your mobile number for the texts, or untick the box.');
  await needFewJoins(env, request);
  await needHuman(request, env, body.turnstile);

  const taken = await env.DB.prepare(
    'SELECT (SELECT 1 FROM users WHERE username = ?1) AS name, (SELECT 1 FROM users WHERE phone = ?2) AS phone'
  ).bind(username, phone).first();
  if (taken.name) throw new Oops(409, 'That username is taken.');
  if (taken.phone) throw new Oops(409, 'That number already has an account. Log in, or leave the number off.');

  const pass_hash = await hashPassword(password);
  if (phone && textsLive(env)) {
    return json(await sendCode(request, env, 'join', phone, { username, pass_hash, consent }));
  }
  const t = now();
  await noteJoin(env, request);
  try {
    const user = await env.DB.prepare(
      `INSERT INTO users (username, pass_hash, phone, phone_confirmed, sms_consent_at, sms_consent_text, created_at)
       VALUES (?1, ?2, ?3, NULL, ?4, ?5, ?6) RETURNING id`
    ).bind(username, pass_hash, phone, consent ? t : null, consent ? CONSENT_TEXT : null, t).first();
    return startSession(env, user.id, { ok: true, username, joined: true });
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) throw new Oops(409, 'Someone just took that username or number. Try another.');
    throw e;
  }
}

// Step 2 of joining: the right code creates the account and logs in.
async function joinConfirm({ env, body }) {
  needDoorOpen(env);
  const row = await useCode(env, 'join', body.id, body.code);
  const p = JSON.parse(row.payload);
  const t = now();
  try {
    const user = await env.DB.prepare(
      `INSERT INTO users (username, pass_hash, phone, phone_confirmed, sms_consent_at, sms_consent_text, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?4) RETURNING id`
    ).bind(p.username, p.pass_hash, row.phone, t, p.consent ? t : null, p.consent ? CONSENT_TEXT : null).first();
    return startSession(env, user.id, { ok: true, username: p.username, joined: true });
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) throw new Oops(409, 'Someone took that username or number in the meantime. Start again.');
    throw e;
  }
}

async function login({ request, env, body }) {
  const username = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '');
  await needFewFailures(env, request, `login:${username}`);
  const user = username && await env.DB.prepare('SELECT id, pass_hash FROM users WHERE username = ?').bind(username).first();
  const ok = await checkPassword(password, user ? user.pass_hash : DUMMY_HASH);
  if (!user || !ok) {
    await noteFailure(env, request, `login:${username}`);
    throw new Oops(401, 'Wrong username or password.');
  }
  return startSession(env, user.id, { ok: true, username });
}

// "Text me a code instead" (also the way back in after a forgotten password).
async function loginCode({ request, env, body }) {
  needDoorOpen(env);
  const username = String(body.username || '').trim().toLowerCase();
  if (!textsLive(env)) throw new Oops(503, "Texted codes aren't on yet. Log in with your password.");
  await needHuman(request, env, body.turnstile);
  const user = username && await env.DB.prepare(
    'SELECT id, phone, sms_opted_out_at FROM users WHERE username = ?'
  ).bind(username).first();
  if (!user) throw new Oops(404, 'No member by that username.');
  if (!user.phone) throw new Oops(409, 'No mobile number on that account. Log in with your password.');
  if (user.sms_opted_out_at) throw new Oops(409, 'Texts are stopped for your number. Text START to the club number first, or log in with your password.');
  const sent = await sendCode(request, env, 'login', user.phone, { user_id: user.id });
  // Only the last 4 digits: the username alone shouldn't reveal someone's number.
  return json({ ...sent, phone: `(â€¢â€¢â€¢) â€¢â€¢â€¢-${user.phone.slice(-4)}` });
}

async function loginCodeConfirm({ env, body }) {
  needDoorOpen(env);
  const row = await useCode(env, 'login', body.id, body.code);
  const { user_id } = JSON.parse(row.payload);
  const user = await env.DB.prepare('SELECT username FROM users WHERE id = ?').bind(user_id).first();
  if (!user) throw new Oops(404, 'That account is gone.');
  // The code reached the phone: that confirms the number.
  await env.DB.prepare('UPDATE users SET phone_confirmed = ? WHERE id = ? AND phone = ? AND phone_confirmed IS NULL')
    .bind(now(), user_id, row.phone).run();
  return startSession(env, user_id, { ok: true, username: user.username });
}

// Add or change the mobile number, from the folio. With texts live a code confirms it
// first (setPhoneConfirm); without, it's saved unconfirmed. A new number drops the texts
// opt-in: that was agreed for the old one.
async function setPhone({ request, env, body }) {
  const user = await currentUser(request, env);
  if (!user) throw new Oops(401, 'Log in first.');
  const phone = cleanPhone(body.phone);
  if (phone === user.phone && (user.phone_confirmed || !textsLive(env))) return json({ ok: true, user: member(user) });
  const other = await env.DB.prepare('SELECT 1 FROM users WHERE phone = ? AND id != ?').bind(phone, user.id).first();
  if (other) throw new Oops(409, 'That number is on another account.');
  if (textsLive(env)) return json(await sendCode(request, env, 'phone', phone, { user_id: user.id }));
  return json({ ok: true, user: member(await savePhone(env, user, phone, null)) });
}

async function setPhoneConfirm({ request, env, body }) {
  const user = await currentUser(request, env);
  if (!user) throw new Oops(401, 'Log in first.');
  const mine = await env.DB.prepare("SELECT payload FROM codes WHERE id = ? AND purpose = 'phone'").bind(Number(body.id) || 0).first();
  if (!mine || JSON.parse(mine.payload).user_id !== user.id) throw new Oops(410, 'That code has expired. Ask for a new one.');
  const row = await useCode(env, 'phone', body.id, body.code);
  return json({ ok: true, user: member(await savePhone(env, user, row.phone, now())) });
}

async function savePhone(env, user, phone, confirmedAt) {
  const keep = phone === user.phone ? 1 : 0;
  try {
    return await env.DB.prepare(
      `UPDATE users SET phone = ?1, phone_confirmed = ?2,
         sms_consent_at = CASE WHEN ?3 THEN sms_consent_at END,
         sms_consent_text = CASE WHEN ?3 THEN sms_consent_text END,
         sms_opted_out_at = CASE WHEN ?3 THEN sms_opted_out_at END
       WHERE id = ?4 RETURNING *`
    ).bind(phone, confirmedAt, keep, user.id).first();
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) throw new Oops(409, 'That number is on another account.');
    throw e;
  }
}

// New password for whoever is logged in; logs out every other device.
async function setPassword({ request, env, body }) {
  const user = await currentUser(request, env);
  if (!user) throw new Oops(401, 'Log in first.');
  const hash = await hashPassword(cleanPassword(body.password));
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').bind(hash, user.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user.id, user.token_hash),
  ]);
  return json({ ok: true });
}

async function logout({ request, env }) {
  const token = readCookie(request);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return json({ ok: true }, 200, { 'set-cookie': cookie(env, '', 0) });
}

// ---- texted codes ----

async function sendCode(request, env, purpose, phone, payload) {
  const ip = request.headers.get('cf-connecting-ip') || '';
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

  const text = `Soft Boys Club: your code is ${code}. It expires in ${CODE_MINUTES} minutes. Don't share it with anyone.`;
  if (env.LOCAL === '1') {
    console.log(`[dev] text to ${phone}: ${text}`);
    return { ok: true, id: row.id, devCode: code };
  }
  try {
    await sendText(env, phone, text);
  } catch (e) {
    console.error('text failed', e.message);
    await env.DB.prepare('UPDATE codes SET used_at = ? WHERE id = ?').bind(t, row.id).run();
    throw new Oops(502, "Couldn't text that number. Check it and try again.");
  }
  return { ok: true, id: row.id };
}

// Check a code; on success mark it used and return its row.
async function useCode(env, purpose, id, code) {
  const row = await env.DB.prepare('SELECT * FROM codes WHERE id = ? AND purpose = ?').bind(Number(id) || 0, purpose).first();
  const t = now();
  if (!row || row.used_at || row.expires_at < t) throw new Oops(410, 'That code has expired. Ask for a new one.');
  if (row.attempts >= CODE_TRIES) throw new Oops(429, 'Too many tries. Ask for a new code.');
  await env.DB.prepare('UPDATE codes SET attempts = attempts + 1 WHERE id = ?').bind(row.id).run();
  const given = String(code || '').replace(/\D/g, '');
  if (!same(await hashCode(given, row.phone, row.created_at), row.code_hash)) {
    const left = CODE_TRIES - row.attempts - 1;
    throw new Oops(401, left > 0 ? `Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Wrong code. Ask for a new one.');
  }
  // Only one request can use it, even if two arrive at once.
  const used = await env.DB.prepare('UPDATE codes SET used_at = ? WHERE id = ? AND used_at IS NULL').bind(t, row.id).run();
  if (!used.meta.changes) throw new Oops(410, 'That code was already used.');
  return row;
}

async function sendText(env, to, body) {
  if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.TWILIO_MESSAGING_SERVICE_SID) {
    throw new Error('Twilio is not set up');
  }
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: 'POST',
    headers: {
      authorization: 'Basic ' + btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`),
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: to, MessagingServiceSid: env.TWILIO_MESSAGING_SERVICE_SID, Body: body }),
  });
  if (!res.ok) {
    const text = await res.text();
    const err = new Error(`Twilio ${res.status}: ${text.slice(0, 300)}`);
    try { err.twilioCode = JSON.parse(text).code; } catch { /* not JSON */ }
    throw err;
  }
}

// ---- dispatch: club texts, written by hand on vip.softboys.club/dispatch/ ----

// Who may send: admins. Keep shared logins (like pioneer) members, or anyone with the
// password can text the whole club.
function canDispatch(env, user) {
  return !!user && user.role === 'admin';
}

const DISPATCH_MAX = 400;          // characters the dispatcher writes (before name + STOP line)
const DISPATCH_MAX_REACH = 40;     // one send's texts must fit the Worker's subrequest limit
const TWILIO_UNSUBSCRIBED = 21610; // that number texted STOP

// Who gets a dispatch, each number once:
//   members: a confirmed number, the box ticked (or texted JOIN), not stopped;
//   texts-only: texted JOIN (subscribers), not stopped, and not already counted as a
//   member or stopped on their account.
const MEMBER_REACH = `phone IS NOT NULL AND phone_confirmed IS NOT NULL
  AND sms_consent_at IS NOT NULL AND sms_opted_out_at IS NULL`;
const PEOPLE_SQL = `
  SELECT phone, 'member' AS kind FROM users WHERE ${MEMBER_REACH}
  UNION ALL
  SELECT s.phone, 'text' AS kind FROM subscribers s WHERE s.opted_out_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM users u WHERE u.phone = s.phone
      AND (u.sms_opted_out_at IS NOT NULL OR (u.phone_confirmed IS NOT NULL AND u.sms_consent_at IS NOT NULL)))`;

// A number that texted STOP: off the list everywhere.
function stopStatements(env, phone, t) {
  return [
    env.DB.prepare('UPDATE subscribers SET opted_out_at = ? WHERE phone = ? AND opted_out_at IS NULL').bind(t, phone),
    env.DB.prepare('UPDATE users SET sms_opted_out_at = ? WHERE phone = ? AND sms_opted_out_at IS NULL').bind(t, phone),
  ];
}

// Every dispatch starts with the club's name and ends with the way out.
function dispatchText(body) {
  let text = String(body || '').trim().replace(/\r\n?/g, '\n');
  if (!/^soft boys club\b/i.test(text)) text = `Soft Boys Club: ${text}`;
  return `${text}\nReply STOP to stop.`;
}

// Texts go out 8 am to 9 pm Pacific only.
function quietHours() {
  const hour = Number(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23',
  }).format(new Date()));
  return hour < 8 || hour >= 21;
}

async function needDispatcher(request, env) {
  const user = await currentUser(request, env);
  if (!user) throw new Oops(401, 'Log in first.');
  if (!canDispatch(env, user)) throw new Oops(403, 'The dispatch desk is house only.');
  return user;
}

async function dispatchDesk({ request, env }) {
  await needDispatcher(request, env);
  const [reach, recent] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(kind = 'text'), 0) AS text FROM (${PEOPLE_SQL})`),
    env.DB.prepare(
      `SELECT d.body, d.recipients, d.failed, d.sent_at, u.username AS sent_by
       FROM dispatches d LEFT JOIN users u ON u.id = d.sent_by ORDER BY d.sent_at DESC LIMIT 20`
    ),
  ]);
  return json({
    reach: reach.results[0].n,
    textOnly: reach.results[0].text,
    textsLive: textsLive(env),
    quiet: quietHours(),
    max: DISPATCH_MAX,
    recent: recent.results,
  });
}

async function dispatchSend({ request, env, body }) {
  const user = await needDispatcher(request, env);
  const message = String(body.body || '').trim();
  if (!message) throw new Oops(400, 'Write the text first.');
  if (message.length > DISPATCH_MAX) throw new Oops(400, `${DISPATCH_MAX} characters at most.`);
  if (env.LOCAL !== '1' && !textsLive(env)) throw new Oops(503, "Texting isn't set up.");
  if (quietHours()) throw new Oops(409, 'Texts go out 8 am to 9 pm Pacific. Send it in the morning.');

  const { results: people } = await env.DB.prepare(PEOPLE_SQL).all();
  // The page shows a count before sending: don't text more (or fewer) people than that.
  if (people.length !== Number(body.expect)) {
    throw new Oops(409, `The list changed: it's ${people.length} now. Check and send again.`);
  }
  if (!people.length) throw new Oops(409, 'Nobody is signed up for the texts yet.');
  if (people.length > DISPATCH_MAX_REACH) {
    throw new Oops(413, `${people.length} people is more than one send can reach (${DISPATCH_MAX_REACH}). Time to batch the sends.`);
  }

  const text = dispatchText(message);
  const t = now();
  // The same text twice in 10 minutes is a double press, not a second dispatch.
  const dupe = await env.DB.prepare('SELECT 1 FROM dispatches WHERE body = ? AND sent_at > ?').bind(text, t - 600).first();
  if (dupe) throw new Oops(409, 'You sent that exact text a few minutes ago.');

  // Logged first, so a send cut short still shows up.
  const row = await env.DB.prepare(
    'INSERT INTO dispatches (body, recipients, failed, sent_by, sent_at) VALUES (?, ?, 0, ?, ?) RETURNING id'
  ).bind(text, people.length, user.id, t).first();

  let failed = 0;
  const stopped = [];
  for (const p of people) {
    try {
      if (env.LOCAL === '1') console.log(`[dev] dispatch to ${p.phone}: ${text}`);
      else await sendText(env, p.phone, text);
    } catch (e) {
      failed++;
      console.error('dispatch text failed', p.kind, `…${p.phone.slice(-4)}`, e.message);
      // They texted STOP and we missed it: Twilio won't send, so the database learns it here.
      if (e.twilioCode === TWILIO_UNSUBSCRIBED) stopped.push(p.phone);
    }
  }
  const updates = [env.DB.prepare('UPDATE dispatches SET failed = ? WHERE id = ?').bind(failed, row.id)];
  for (const phone of stopped) updates.push(...stopStatements(env, phone, t));
  await env.DB.batch(updates);
  return json({ ok: true, sent: people.length - failed, failed, stopped: stopped.length, text });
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

// Our answer to Twilio: nothing, or one text back (a <Message>).
const xmlText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function twiml(status = 200, reply = '') {
  if (status !== 200) return new Response('Forbidden', { status, headers: { 'content-type': 'text/plain' } });
  const body = reply ? `<Message>${xmlText(reply)}</Message>` : '';
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`, {
    headers: { 'content-type': 'text/xml' },
  });
}

async function smsIn(request, env) {
  const raw = await request.text();
  if (raw.length > 8000) return twiml(403);
  const params = new URLSearchParams(raw);
  if (!(await twilioSigned(request, env, params))) {
    console.warn('sms in: bad signature', env.LOCAL === '1' ? `(signed URL: ${request.url}, token ${env.TWILIO_AUTH_TOKEN ? 'set' : 'missing'})` : '');
    return twiml(403);
  }

  const from = params.get('From') || '';
  if (!/^\+1[2-9]\d{2}[2-9]\d{6}$/.test(from)) return twiml();   // US numbers only
  // Advanced Opt-Out names the keyword (STOP / START / HELP); else read the text itself.
  const type = (params.get('OptOutType') || '').toUpperCase();
  const word = (params.get('Body') || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
  const t = now();

  if (type === 'STOP' || (!type && STOP_WORDS.includes(word))) {
    await env.DB.batch(stopStatements(env, from, t));
    console.log(`sms in: STOP from …${from.slice(-4)}`);
  } else if (type === 'START' || (!type && START_WORDS.includes(word))) {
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
    if (!twilioWelcomes && env.JOIN_WELCOME) return twiml(200, env.JOIN_WELCOME);
  }
  return twiml();
}

// Twilio's request signature: HMAC-SHA1 (auth token) over the URL plus every posted
// field, sorted by name, as name+value; base64; sent as X-Twilio-Signature.
async function twilioSigned(request, env, params) {
  const given = request.headers.get('x-twilio-signature') || '';
  if (!env.TWILIO_AUTH_TOKEN || !given) return false;
  const keys = [...new Set(params.keys())].sort();
  let data = request.url;
  for (const k of keys) for (const v of params.getAll(k)) data += k + v;
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(env.TWILIO_AUTH_TOKEN), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)));
  return same(btoa(String.fromCharCode(...mac)), given);
}

// ---- grab (worker/grab.js): a song on the radio -> its album on pioneer ----

// Who may grab: admins (it fills pioneer for everyone). Widen here to let members grab.
function canGrab(user) {
  return !!user && user.role === 'admin';
}

async function needGrabber(request, env) {
  const user = await currentUser(request, env);
  if (!user) throw new Oops(401, 'Log in first.');
  if (!canGrab(user)) throw new Oops(403, "Only the club's admins can grab.");
  return user;
}

async function grab({ request, env, body }) {
  await needGrabber(request, env);
  const { status, ...out } = await queueGrab(env, body);
  return json(out, status);
}

async function grabs({ request, env }) {
  await needGrabber(request, env);
  return json({ grabs: await recentGrabs(env) });
}

// ---- sessions ----

async function startSession(env, userId, body) {
  const token = newToken();
  const t = now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .bind(await sha256(token), userId, t, t + SESSION_DAYS * 86400),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(t),
  ]);
  return json(body, 200, { 'set-cookie': cookie(env, token, SESSION_DAYS * 86400) });
}

async function currentUser(request, env) {
  const token = readCookie(request);
  if (!token) return null;
  const tokenHash = await sha256(token);
  const user = await env.DB.prepare(
    `SELECT u.*, s.token_hash FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`
  ).bind(tokenHash, now()).first();
  return user || null;
}

function readCookie(request) {
  const m = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? m[1] : null;
}

// One login for softboys.club and pioneer.softboys.club; host-only when testing locally.
function cookie(env, value, maxAge) {
  const domain = env.LOCAL === '1' ? '' : '; Domain=.softboys.club';
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}${domain}`;
}

// ---- checks ----

const doorOpen = (env) => env.DOOR_OPEN === '1';

// Texting works once Twilio's secrets are in (after the campaign is approved). Locally
// nothing is really texted (the code comes back in the reply); TEXTS_OFF=1 tries it without.
const textsLive = (env) => (env.LOCAL === '1' && env.TEXTS_OFF !== '1') ||
  !!(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_MESSAGING_SERVICE_SID);

// Sign-ups per address per hour: the bot check is the main guard, this is the backstop.
async function needFewJoins(env, request) {
  const key = `join:${request.headers.get('cf-connecting-ip') || ''}`;
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM failures WHERE key = ? AND at > ?')
    .bind(key, now() - 3600).first();
  if (row.n >= JOINS_PER_IP_HOUR) throw new Oops(429, 'Too many sign-ups from here. Try again in an hour.');
}

async function noteJoin(env, request) {
  await env.DB.prepare('INSERT INTO failures (key, at) VALUES (?, ?)')
    .bind(`join:${request.headers.get('cf-connecting-ip') || ''}`, now()).run();
}

function needDoorOpen(env) {
  if (!doorOpen(env)) throw new Oops(403, "Sign-up isn't open yet. Check back soon.");
}

// Form posts only from our own pages.
function checkOrigin(request, env) {
  const origin = request.headers.get('origin') || '';
  if (ORIGINS.includes(origin)) return;
  if (env.LOCAL === '1') return;  // wrangler dev rewrites Origin to the live host
  throw new Oops(403, 'Wrong origin.');
}

async function readBody(request) {
  if (!(request.headers.get('content-type') || '').includes('application/json')) {
    throw new Oops(415, 'Send JSON.');
  }
  const text = await request.text();
  if (text.length > 4000) throw new Oops(413, 'Too much.');
  try { return JSON.parse(text) || {}; } catch { throw new Oops(400, 'Bad JSON.'); }
}

function cleanUsername(s) {
  const u = String(s || '').trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(u)) throw new Oops(400, 'Username: 3â€“20 letters, numbers or _.');
  return u;
}

function cleanPassword(s) {
  const p = String(s || '');
  if (p.length < 5) throw new Oops(400, 'Password: 5 characters or more.');
  if (p.length > 200) throw new Oops(400, 'Password: 200 characters at most.');
  return p;
}

// US numbers only, stored as +1XXXXXXXXXX.
function cleanPhone(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(d)) throw new Oops(400, 'Mobile number: a US number, like (555) 555-0123.');
  return `+1${d}`;
}

// Cloudflare Turnstile: the bot check, before anything gets texted.
async function needHuman(request, env, token) {
  if (!env.TURNSTILE_SECRET) throw new Oops(503, 'The bot check is not set up yet.');
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({
      secret: env.TURNSTILE_SECRET,
      response: String(token || ''),
      remoteip: request.headers.get('cf-connecting-ip') || '',
    }),
  });
  const out = await res.json().catch(() => ({}));
  if (!out.success) throw new Oops(403, 'The bot check failed. Reload the page and try again.');
}

async function needFewFailures(env, request, key) {
  const ip = `ip:${request.headers.get('cf-connecting-ip') || ''}`;
  const row = await env.DB.prepare(
    'SELECT (SELECT COUNT(*) FROM failures WHERE key = ?1 AND at > ?3) AS k, (SELECT COUNT(*) FROM failures WHERE key = ?2 AND at > ?3) AS ip'
  ).bind(key, ip, now() - 900).first();
  if (row.k >= FAILS_PER_15_MIN || row.ip >= FAILS_PER_15_MIN * 3) {
    throw new Oops(429, 'Too many wrong tries. Wait 15 minutes, or use "text me a code".');
  }
}

async function noteFailure(env, request, key) {
  const ip = `ip:${request.headers.get('cf-connecting-ip') || ''}`;
  const t = now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO failures (key, at) VALUES (?, ?), (?, ?)').bind(key, t, ip, t),
    env.DB.prepare('DELETE FROM failures WHERE at < ?').bind(t - 8 * 86400),   // the Monday email counts a week
  ]);
}
