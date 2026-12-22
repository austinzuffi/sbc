// Small things every part of the Worker uses: answers, errors, and checks on what comes in.

export const now = () => Math.floor(Date.now() / 1000);

// Something the visitor can act on, said on the page. Anything else thrown is a crash: it is
// mailed to the admin (alerts.js) and the page only says "Something went wrong".
export class Oops extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });

export const text = (status, body) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

export const ipOf = (request) => request.headers.get('cf-connecting-ip') || '';
export const isTaken = (e) => /UNIQUE/i.test(String(e && e.message));

// ---- switches ----

export const isLocal = (env) => env.LOCAL === '1';
export const doorOpen = (env) => env.DOOR_OPEN === '1';
export function needDoorOpen(env) {
  if (!doorOpen(env)) throw new Oops(403, "Sign-up isn't open yet. Check back soon.");
}

// ---- what comes in ----

const ORIGINS = ['softboys.club', 'www.softboys.club', 'pioneer.softboys.club', 'vip.softboys.club']
  .map((host) => `https://${host}`);

// Form posts only from our own pages.
export function checkOrigin(request, env) {
  if (ORIGINS.includes(request.headers.get('origin'))) return;
  if (isLocal(env)) return;  // wrangler dev rewrites Origin to the live host
  throw new Oops(403, 'Wrong origin.');
}

export async function readBody(request) {
  if (!(request.headers.get('content-type') || '').includes('application/json')) throw new Oops(415, 'Send JSON.');
  const body = await request.text();
  if (body.length > 4000) throw new Oops(413, 'Too much.');
  try { return JSON.parse(body) || {}; } catch { throw new Oops(400, 'Bad JSON.'); }
}

export function cleanUsername(s) {
  const u = String(s || '').trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(u)) throw new Oops(400, 'Username: 3–20 letters, numbers or _.');
  return u;
}

export function cleanPassword(s) {
  const p = String(s || '');
  if (p.length < 5) throw new Oops(400, 'Password: 5 characters or more.');
  if (p.length > 200) throw new Oops(400, 'Password: 200 characters at most.');
  return p;
}

// US numbers only, stored as +1XXXXXXXXXX.
export const US_PHONE = /^\+1[2-9]\d{2}[2-9]\d{6}$/;
export function cleanPhone(s) {
  const phone = `+1${String(s || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '')}`;
  if (!US_PHONE.test(phone)) throw new Oops(400, 'Mobile number: a US number, like (555) 555-0123.');
  return phone;
}

// Cloudflare Turnstile: the bot check, before anything gets texted or made.
export async function needHuman(request, env, token) {
  if (!env.TURNSTILE_SECRET) throw new Oops(503, 'The bot check is not set up yet.');
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: String(token || ''), remoteip: ipOf(request) }),
  });
  const out = await res.json().catch(() => ({}));
  if (!out.success) throw new Oops(403, 'The bot check failed. Reload the page and try again.');
}

// ---- counting (the failures table): wrong passwords, sign-ups per address, errors ----
// Rows are kept 8 days (tidy.js), so the Monday email can count a week.

export async function countSince(env, key, seconds) {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM failures WHERE key = ? AND at > ?')
    .bind(key, now() - seconds).first();
  return row.n;
}

export const note = (env, key) =>
  env.DB.prepare('INSERT INTO failures (key, at) VALUES (?, ?)').bind(key, now()).run();
