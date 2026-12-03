// Backstage accounts: the door (sign-up), login, logout, and pioneer.softboys.club behind
// the login (worker/pioneer.js). Every request runs this Worker first (run_worker_first):
// pioneer's host goes to the gate, /api/* to the routes below, the rest to the static
// front page.
//
// Plan: docs/backstage-plan.md in the private softboys-club repo.
//
// Settings (wrangler.jsonc vars, or .dev.vars locally):
//   DOOR_OPEN = "1"         sign-up and texted login codes work (off: closed, as live today)
//   TURNSTILE_SITE_KEY      the bot check's public key
//   DAILY_CODE_CAP          most codes texted per 24 h, whole site (default 40)
//   LOCAL = "1"             .dev.vars only: localhost may post, host-only cookie, and
//                           nothing is texted: the code comes back in the reply
//   PIONEER_ORIGIN          local only: where the pioneer gate fetches from
// Secrets (npx wrangler secret put NAME):
//   TURNSTILE_SECRET, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_MESSAGING_SERVICE_SID,
//   BACKSTAGE_KEY (the header Whatbox's nginx lets through without its password box)

import { pioneer } from './pioneer.js';
import { hashPassword, checkPassword, DUMMY_HASH, sha256, newToken, newCode, hashCode, same } from './crypto.js';

const SESSION_DAYS = 90;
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
  async fetch(request, env) {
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
      return json({ error: 'Something went wrong. Try again in a minute.' }, 500);
    }
  },
};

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
};

// ---- routes ----

// What the door page needs: is it open, the bot check key, and who's logged in.
async function status({ request, env }) {
  const user = await currentUser(request, env);
  return json({
    open: doorOpen(env),
    turnstileSiteKey: env.TURNSTILE_SITE_KEY || null,
    user: user && member(user),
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
  '/favicon-32x32.png': '/favicon-32x32.png',
};

async function vipFile(request, env, url, path) {
  const user = await currentUser(request, env);
  if (!user) {
    const login = env.LOCAL === '1' ? '/join/?login'
      : `https://softboys.club/join/?login&next=${encodeURIComponent(`https://${VIP}/`)}`;
    return Response.redirect(new URL(login, url), 302);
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
    phoneEnds: String(u.phone).slice(-4),
    texts: !!u.sms_consent_at && !u.sms_opted_out_at,
  };
}

// The texts switch on the member page. On records consent the same way the sign-up box
// does (time + the wording shown); off stops dispatch texts. Codes still go to the number.
async function setTexts({ request, env, body }) {
  const user = await currentUser(request, env);
  if (!user) throw new Oops(401, 'Log in first.');
  const t = now();
  if (body.on === true) {
    await env.DB.prepare('UPDATE users SET sms_consent_at = ?, sms_consent_text = ?, sms_opted_out_at = NULL WHERE id = ?')
      .bind(t, CONSENT_TEXT, user.id).run();
  } else {
    await env.DB.prepare('UPDATE users SET sms_opted_out_at = ? WHERE id = ?').bind(t, user.id).run();
  }
  return json({ ok: true, texts: body.on === true });
}

// Step 1 of joining: check everything, then text a code to the number.
async function join({ request, env, body }) {
  needDoorOpen(env);
  const username = cleanUsername(body.username);
  const password = cleanPassword(body.password);
  const phone = cleanPhone(body.phone);
  await needHuman(request, env, body.turnstile);

  const taken = await env.DB.prepare(
    'SELECT (SELECT 1 FROM users WHERE username = ?1) AS name, (SELECT 1 FROM users WHERE phone = ?2) AS phone'
  ).bind(username, phone).first();
  if (taken.name) throw new Oops(409, 'That username is taken.');
  if (taken.phone) throw new Oops(409, 'That number already has an account. Log in, or use "text me a code".');

  const payload = {
    username,
    pass_hash: await hashPassword(password),
    consent: body.smsConsent === true,
  };
  return json(await sendCode(request, env, 'join', phone, payload));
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
    return startSession(env, user.id, { ok: true, username: p.username });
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
  await needHuman(request, env, body.turnstile);
  const user = username && await env.DB.prepare(
    'SELECT id, phone, sms_opted_out_at FROM users WHERE username = ?'
  ).bind(username).first();
  if (!user) throw new Oops(404, 'No member by that username.');
  if (user.sms_opted_out_at) throw new Oops(409, 'Texts are stopped for your number. Text START to the club number first, or log in with your password.');
  const sent = await sendCode(request, env, 'login', user.phone, { user_id: user.id });
  // Only the last 4 digits: the username alone shouldn't reveal someone's number.
  return json({ ...sent, phone: `(•••) •••-${user.phone.slice(-4)}` });
}

async function loginCodeConfirm({ env, body }) {
  needDoorOpen(env);
  const row = await useCode(env, 'login', body.id, body.code);
  const { user_id } = JSON.parse(row.payload);
  const user = await env.DB.prepare('SELECT username FROM users WHERE id = ?').bind(user_id).first();
  if (!user) throw new Oops(404, 'That account is gone.');
  return startSession(env, user_id, { ok: true, username: user.username });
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
  if (!res.ok) throw new Error(`Twilio ${res.status}: ${(await res.text()).slice(0, 300)}`);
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
  if (!/^[a-z0-9_]{3,20}$/.test(u)) throw new Oops(400, 'Username: 3–20 letters, numbers or _.');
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
    env.DB.prepare('DELETE FROM failures WHERE at < ?').bind(t - 86400),
  ]);
}
